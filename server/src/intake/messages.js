import { runNotFound } from './errors.js';
import { check, readAmount, readBankReference, readChoice, readId, readObject, readTime } from './fields.js';

const PAYMENT_TYPES = ['payment.created', 'payment.paid', 'payment.failed'];
const REFUND_TYPES = ['refund.created', 'refund.processed', 'refund.failed'];

// The workers are woken after the message is safe in the database.
export function saveMessageRoute(pool, wakeWorkers) {
  return async (req, res) => {
    const message = readMessage(req.json);
    const isNew = await saveMessage(pool, message, req.body);
    res.json({ received: true, duplicate: !isNew });
    if (isNew) wakeWorkers();
  };
}

export function readMessage(json) {
  const body = readObject(json, 'The body');
  const eventId = readId(body, 'eventId', 'evt_');
  const runId = readId(body, 'runId', 'run_');
  const type = readChoice(body, 'type', [...PAYMENT_TYPES, ...REFUND_TYPES]);
  const occurredAt = readTime(body, 'occurredAt');
  const payment = readPayment(body.payment);
  const refund = readRefund(body.refund, type);
  return { eventId, runId, type, occurredAt, payment, refund };
}

function readPayment(value) {
  const payment = readObject(value, 'payment');
  return {
    paymentId: readId(payment, 'paymentId', 'pay_', 'payment.'),
    orderId: readId(payment, 'orderId', 'ord_', 'payment.'),
    amountPaise: readAmount(payment, 'amountPaise', 'payment.'),
    method: readChoice(payment, 'method', ['upi', 'card', 'netbanking'], 'payment.'),
    bankReference: readBankReference(payment, 'payment.'),
  };
}

function readRefund(value, type) {
  if (PAYMENT_TYPES.includes(type)) {
    check(value === null, 'refund', 'must be null on a payment message');
    return null;
  }
  const refund = readObject(value, 'refund');
  return {
    refundId: readId(refund, 'refundId', 'rfd_', 'refund.'),
    amountPaise: readAmount(refund, 'amountPaise', 'refund.'),
    bankReference: readBankReference(refund, 'refund.'),
  };
}

// Returns false when this run already has the message. We don't look first and insert after: two copies arriving
// together would both find nothing. The table's unique key lets exactly one of them in.
// `bytes` is the body exactly as it came: the proof of what we were told.
async function saveMessage(pool, message, bytes) {
  try {
    await pool.query('INSERT INTO messages (run_id, event_id, payment_id, body) VALUES (?, ?, ?, ?)', [
      message.runId,
      message.eventId,
      message.payment.paymentId,
      bytes,
    ]);
    return true;
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') throw runNotFound();
    if (isRepeatedMessage(error)) {
      await reportOtherContent(pool, message, bytes);
      return false;
    }
    throw error;
  }
}

// The first copy counts. If the second says something else, the sender has a fault that somebody should hear about.
async function reportOtherContent(pool, { runId, eventId }, bytes) {
  const [rows] = await pool.query('SELECT 1 FROM messages WHERE run_id = ? AND event_id = ? AND body <> ?', [runId, eventId, bytes]);
  if (rows.length > 0) console.error(`Message ${eventId} came again with other content. The first one was kept.`);
}

// Checks which key was hit, so a clash on any other key is still reported as an error.
function isRepeatedMessage(error) {
  return error.code === 'ER_DUP_ENTRY' && error.sqlMessage.endsWith("for key 'messages.messages_once'");
}
