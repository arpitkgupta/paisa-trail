import { ApiError } from '../intake/errors.js';
import { isId, isTime } from '../intake/fields.js';
import { findRun } from './runs.js';

const STATUSES = ['created', 'failed', 'paid'];
const PROBLEMS = [
  'DEBITED_NOT_CONFIRMED',
  'CONFIRMED_NOT_SETTLED',
  'DOUBLE_DEBIT',
  'AMOUNT_MISMATCH',
  'REFUND_LATE',
  'UNMATCHED',
];
const NORMAL_LIMIT = 50;
const MAX_LIMIT = 100;

export function paymentsRoute(pool) {
  return async (req, res) => {
    const filters = readFilters(req.query);
    const run = await findRun(pool, req.params.runId);
    res.json(canMatch(filters) ? await findPage(pool, run.id, filters) : { payments: [], nextCursor: null });
  };
}

// Nothing looks for problems until phase 2, so no payment has one. And text that isn't an id can't be found: MySQL
// even gives an error when it has to compare the id columns with text like "₹".
function canMatch({ problem, q }) {
  return !problem && (!q || isId(q, 'pay_') || isId(q, 'ord_'));
}

function readFilters(query) {
  const limit = readText(query, 'limit');
  const isLimit = limit === null || (/^\d{1,3}$/.test(limit) && Number(limit) >= 1 && Number(limit) <= MAX_LIMIT);
  if (!isLimit) throw invalidQuery(`limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  return {
    status: readChoice(query, 'status', STATUSES),
    problem: readChoice(query, 'problem', PROBLEMS),
    q: readText(query, 'q'),
    limit: Number(limit ?? NORMAL_LIMIT),
    after: readCursor(readText(query, 'cursor')),
  };
}

const invalidQuery = (message) => new ApiError(400, 'INVALID_QUERY', message);

// An empty value is the same as leaving it out. A name given twice arrives as a list.
function readText(query, name) {
  const value = query[name];
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string') throw invalidQuery(`${name} can be given only once.`);
  return value;
}

function readChoice(query, name, choices) {
  const value = readText(query, name);
  if (value !== null && !choices.includes(value)) {
    throw invalidQuery(`${name} must be one of: ${choices.join(', ')}.`);
  }
  return value;
}

// The cursor says which payment the page before ended with. The next page starts right after that one, so payments
// that were added in the meantime can't push others onto two pages, as they would with page numbers.
function makeCursor(payment) {
  const { startedAt, paymentId } = payment;
  return Buffer.from(JSON.stringify({ startedAt, paymentId })).toString('base64url');
}

function readCursor(text) {
  if (text === null) return null;
  try {
    const { startedAt, paymentId } = JSON.parse(Buffer.from(text, 'base64url').toString());
    if (isTime(startedAt) && isId(paymentId, 'pay_')) return { startedAt: new Date(startedAt), paymentId };
  } catch {
    // Not JSON: refused below, like a cursor with the wrong things in it.
  }
  throw invalidQuery('cursor must be the nextCursor of the page before.');
}

async function findPage(pool, runId, { status, q, limit, after }) {
  const { where, values } = makeConditions(runId, { status, q, after });
  // One more than asked for, to know whether there's another page.
  const [rows] = await pool.query(
    `SELECT
       payments.payment_id AS paymentId,
       payments.order_id AS orderId,
       payments.amount_paise AS amountPaise,
       payments.method,
       payments.status,
       orders.status AS orderStatus,
       (SELECT refunds.status FROM refunds
        WHERE refunds.run_id = payments.run_id AND refunds.payment_id = payments.payment_id
        ORDER BY refunds.created_at DESC, refunds.refund_id DESC
        LIMIT 1) AS refundStatus,
       payments.started_at AS startedAt,
       payments.updated_at AS updatedAt
     FROM payments
     LEFT JOIN orders ON orders.run_id = payments.run_id AND orders.order_id = payments.order_id
     WHERE ${where}
     ORDER BY payments.started_at DESC, payments.payment_id DESC
     LIMIT ?`,
    [...values, limit + 1],
  );
  const page = rows.slice(0, limit);
  return {
    payments: page.map(({ startedAt, updatedAt, ...row }) => ({ ...row, problems: [], startedAt, updatedAt })),
    nextCursor: rows.length > limit ? makeCursor(page.at(-1)) : null,
  };
}

// Only fixed text goes into the SQL. Everything the visitor typed goes in as a value.
function makeConditions(runId, { status, q, after }) {
  const conditions = ['payments.run_id = ?'];
  const values = [runId];
  if (status) {
    conditions.push('payments.status = ?');
    values.push(status);
  }
  if (q) {
    conditions.push('(payments.payment_id = ? OR payments.order_id = ?)');
    values.push(q, q);
  }
  if (after) {
    conditions.push('(payments.started_at < ? OR (payments.started_at = ? AND payments.payment_id < ?))');
    values.push(after.startedAt, after.startedAt, after.paymentId);
  }
  return { where: conditions.join(' AND '), values };
}
