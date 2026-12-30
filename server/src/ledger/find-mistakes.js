import { parseJson } from '../intake/signed-body.js';
import { readSnapshot } from '../snapshot.js';
import { rebuildState } from '../worker/payment-state.js';
import { findDifference, whereMoneyShouldBe } from './records.js';

// Finds what's wrong in one run's money records:
// - `movementIds`: movements that don't add up to zero, or have fewer than two sides
// - `wrongTotals`: payments and refunds whose entries don't add up to what their status says. `refundId` is null for
//   the payment itself.
// - `parkedEventIds`: messages we gave up on, so what they say is in no total
// - `outdatedPaymentIds`: payments that say something else than their messages do
// - `overRefundedPaymentIds`: payments with more money returned than was paid. The records are right, the story isn't.
export function findMistakes(pool, runId) {
  return readSnapshot(pool, async (connection) => ({
    movementIds: await findBrokenMovements(connection, runId),
    wrongTotals: await findWrongTotals(connection, runId),
    parkedEventIds: await findIds(connection, "SELECT event_id AS id FROM messages WHERE run_id = ? AND state = 'parked' ORDER BY id", runId),
    outdatedPaymentIds: await findOutdatedPayments(connection, runId),
    overRefundedPaymentIds: await findIds(
      connection,
      `SELECT payments.payment_id AS id
       FROM payments JOIN refunds ON refunds.run_id = payments.run_id AND refunds.payment_id = payments.payment_id
       WHERE payments.run_id = ? AND refunds.status = 'processed'
       GROUP BY payments.payment_id, payments.amount_paise
       HAVING SUM(refunds.amount_paise) > payments.amount_paise
       ORDER BY id`,
      runId,
    ),
  }));
}

async function findIds(connection, sql, runId) {
  const [rows] = await connection.query(sql, [runId]);
  return rows.map((row) => row.id);
}

// Works every payment out again from its saved messages. One with a message still waiting isn't finished, so it's left out.
async function findOutdatedPayments(connection, runId) {
  const [messages] = await connection.query(
    `SELECT payment_id AS paymentId, state, body FROM messages WHERE run_id = ? ORDER BY payment_id`,
    [runId],
  );
  const [payments] = await connection.query(
    `SELECT payment_id AS paymentId, order_id AS orderId, amount_paise AS amountPaise, method,
       bank_reference AS bankReference, status FROM payments WHERE run_id = ?`,
    [runId],
  );
  const [refunds] = await connection.query(
    `SELECT payment_id AS paymentId, refund_id AS refundId, amount_paise AS amountPaise,
       bank_reference AS bankReference, status FROM refunds WHERE run_id = ?`,
    [runId],
  );
  const paymentById = new Map(payments.map((payment) => [payment.paymentId, payment]));
  const refundsByPayment = Map.groupBy(refunds, (refund) => refund.paymentId);
  const outdated = [];
  for (const [paymentId, own] of Map.groupBy(messages, (message) => message.paymentId)) {
    if (own.some((message) => message.state === 'waiting')) continue;
    const told = rebuildState(own.map((message) => parseJson(message.body)));
    const saved = { payment: paymentById.get(paymentId), refunds: refundsByPayment.get(paymentId) ?? [] };
    if (inWords(told) !== inWords(saved)) outdated.push(paymentId);
  }
  return outdated;
}

function inWords({ payment, refunds }) {
  const both = [
    ['orderId', 'amountPaise', 'method', 'bankReference', 'status'].map((name) => payment?.[name]),
    refunds.map((r) => [r.refundId, r.amountPaise, r.bankReference, r.status].join()).sort(),
  ];
  return JSON.stringify(both);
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
