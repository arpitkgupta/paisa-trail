import { readSnapshot } from '../snapshot.js';
import { findDifference, whereMoneyShouldBe } from './records.js';

// Finds what's wrong in one run's money records:
// - `movementIds`: movements that don't add up to zero, or have fewer than two sides
// - `wrongTotals`: payments and refunds whose entries don't add up to what their status says. `refundId` is null for
//   the payment itself.
export function findMistakes(pool, runId) {
  return readSnapshot(pool, async (connection) => ({
    movementIds: await findBrokenMovements(connection, runId),
    wrongTotals: await findWrongTotals(connection, runId),
  }));
}

async function findBrokenMovements(connection, runId) {
  // LEFT JOIN, so a movement that has lost all of its sides is found too.
  const [rows] = await connection.query(
    `SELECT movements.id
     FROM movements LEFT JOIN entries ON entries.movement_id = movements.id
     WHERE movements.run_id = ?
     GROUP BY movements.id
     HAVING COUNT(entries.account) < 2 OR SUM(entries.amount_paise) <> 0
     ORDER BY movements.id`,
    [runId],
  );
  return rows.map((row) => row.id);
}

async function findWrongTotals(connection, runId) {
  const [records] = await connection.query(
    `SELECT payment_id AS paymentId, '' AS refundId, 0 AS isRefund, status, amount_paise AS amountPaise
     FROM payments WHERE run_id = ?
     UNION ALL
     SELECT payment_id, refund_id, 1, status, amount_paise
     FROM refunds WHERE run_id = ?
     ORDER BY paymentId, refundId`,
    [runId, runId],
  );
  const [totals] = await connection.query(
    `SELECT movements.payment_id AS paymentId, movements.refund_id AS refundId, entries.account,
       SUM(entries.amount_paise) AS amountPaise
     FROM movements JOIN entries ON entries.movement_id = movements.id
     WHERE movements.run_id = ?
     GROUP BY movements.payment_id, movements.refund_id, entries.account`,
    [runId],
  );

  const all = new Map();
  const find = ({ paymentId, refundId }) => {
    const key = `${paymentId} ${refundId}`;
    // Money recorded for a payment or refund that doesn't exist should add up to nothing.
    if (!all.has(key)) all.set(key, { paymentId, refundId: refundId || null, wanted: [], current: [] });
    return all.get(key);
  };
  for (const record of records) find(record).wanted = whereMoneyShouldBe(record);
  for (const total of totals) find(total).current.push([total.account, Number(total.amountPaise)]);

  return [...all.values()]
    .filter(({ wanted, current }) => findDifference(wanted, current).length > 0)
    .map(({ paymentId, refundId }) => ({ paymentId, refundId }));
}
