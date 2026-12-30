import { parseJson } from '../intake/signed-body.js';
import { recordMoney } from '../ledger/records.js';
import { rebuildState } from './payment-state.js';

// Handles one message: rebuilds its payment from everything saved about it, and adds the money that moved.
// The lock comes before the reading. Otherwise a worker that read first and wrote last would put old state back
// over what another worker just saved.
export async function updatePayment(connection, message) {
  const { runId, paymentId } = message;
  await lockPayment(connection, runId, paymentId, parseJson(message.body));
  const { payment, refunds } = rebuildState(await readMessages(connection, runId, paymentId));
  await savePayment(connection, runId, payment);
  if (refunds.length > 0) await saveRefunds(connection, runId, paymentId, refunds);
  await recordMoney(connection, message, { payment, refunds });
}

// There's no row to lock when this is the payment's first message, so this adds one, or locks the one that's there.
// The row is filled in properly before anyone else can see it.
async function lockPayment(connection, runId, paymentId, { payment, occurredAt }) {
  const time = new Date(occurredAt);
  await connection.query(
    `INSERT INTO payments (run_id, payment_id, order_id, amount_paise, method, status, started_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'created', ?, ?)
     ON DUPLICATE KEY UPDATE payment_id = payments.payment_id`,
    [runId, paymentId, payment.orderId, payment.amountPaise, payment.method, time, time],
  );
}

async function readMessages(connection, runId, paymentId) {
  const [rows] = await connection.query('SELECT body FROM messages WHERE run_id = ? AND payment_id = ?', [
    runId,
    paymentId,
  ]);
  return rows.map((row) => parseJson(row.body));
}

async function savePayment(connection, runId, payment) {
  await connection.query(
    `UPDATE payments
     SET order_id = ?, amount_paise = ?, method = ?, bank_reference = ?, status = ?, started_at = ?, updated_at = ?
     WHERE run_id = ? AND payment_id = ?`,
    [
      payment.orderId,
      payment.amountPaise,
      payment.method,
      payment.bankReference,
      payment.status,
      payment.startedAt,
      payment.updatedAt,
      runId,
      payment.paymentId,
    ],
  );
}

async function saveRefunds(connection, runId, paymentId, refunds) {
  const rows = refunds.map((r) => [
    runId,
    r.refundId,
    paymentId,
    r.amountPaise,
    r.bankReference,
    r.status,
    r.createdAt,
    r.updatedAt,
  ]);
  await connection.query(
    `INSERT INTO refunds
       (run_id, refund_id, payment_id, amount_paise, bank_reference, status, created_at, updated_at)
     VALUES ? AS new
     ON DUPLICATE KEY UPDATE
       amount_paise = new.amount_paise,
       bank_reference = new.bank_reference,
       status = new.status,
       created_at = new.created_at,
       updated_at = new.updated_at`,
    [rows],
  );
}
