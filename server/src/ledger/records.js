// The rules under "Money records" in docs/api.md. The amounts of each movement add up to zero.

// Where the money of a payment or refund should be now, as [account, amount in paise] pairs.
// `status` is one of the payment's or the refund's own; "created" means something else for each of them.
export function whereMoneyShouldBe({ isRefund, status, amountPaise }) {
  if (!isRefund && status === 'paid') return [['customer', -amountPaise], ['payment_company', amountPaise]];
  if (isRefund && status === 'created') return [['payment_company', -amountPaise], ['on_the_way_back', amountPaise]];
  if (isRefund && status === 'processed') return [['payment_company', -amountPaise], ['customer', amountPaise]];
  return [];
}

// What has to be added to `current` to get to `wanted`. Accounts that are already right are left out.
export function findDifference(wanted, current) {
  const difference = new Map(wanted);
  for (const [account, amountPaise] of current) {
    difference.set(account, (difference.get(account) ?? 0) - amountPaise);
  }
  return [...difference].filter(([, amountPaise]) => amountPaise !== 0);
}

// Adds the movements that bring the records up to the state the payment was just rebuilt to.
// The caller must hold the lock on the payment's row. Otherwise two workers could both read the old totals, and both
// add the same difference.
export async function recordMoney(connection, message, { payment, refunds }) {
  const totals = await readTotals(connection, message);
  const records = [
    { ...payment, refundId: '', isRefund: false, cause: `payment.${payment.status}` },
    ...refunds.map((refund) => ({ ...refund, isRefund: true, cause: `refund.${refund.status}` })),
  ];
  for (const record of records) {
    const difference = findDifference(whereMoneyShouldBe(record), totals.get(record.refundId) ?? []);
    if (difference.length > 0) await addMovement(connection, message, record, difference);
  }
}

// What the entries add up to now, for the payment itself (under '') and for each of its refunds.
async function readTotals(connection, { runId, paymentId }) {
  const [rows] = await connection.query(
    `SELECT movements.refund_id AS refundId, entries.account, SUM(entries.amount_paise) AS amountPaise
     FROM movements JOIN entries ON entries.movement_id = movements.id
     WHERE movements.run_id = ? AND movements.payment_id = ?
     GROUP BY movements.refund_id, entries.account`,
    [runId, paymentId],
  );
  const totals = new Map();
  for (const { refundId, account, amountPaise } of rows) {
    // MySQL's SUM comes back as text.
    totals.set(refundId, [...(totals.get(refundId) ?? []), [account, Number(amountPaise)]]);
  }
  return totals;
}

async function addMovement(connection, { id, runId, paymentId }, { refundId, cause }, difference) {
  const [{ insertId }] = await connection.query(
    'INSERT INTO movements (run_id, payment_id, refund_id, message_id, cause) VALUES (?, ?, ?, ?, ?)',
    [runId, paymentId, refundId, id, cause],
  );
  await connection.query('INSERT INTO entries (movement_id, account, amount_paise) VALUES ?', [
    difference.map(([account, amountPaise]) => [insertId, account, amountPaise]),
  ]);
}
