import { isId, isTime } from '../intake/fields.js';
import { PROBLEM_CODES } from '../matching/codes.js';
import { makeCursor, readChoice, readCursor, readLimit, readProblemCode, readText } from './query.js';
import { findRun } from './runs.js';

const STATUSES = ['created', 'failed', 'paid'];

export function paymentsRoute(pool) {
  return async (req, res) => {
    const filters = readFilters(req.query);
    const run = await findRun(pool, req.params.runId);
    res.json(canMatch(filters) ? await findPage(pool, run.id, filters) : { payments: [], nextCursor: null });
  };
}

// Text that isn't an id can't be found: MySQL even gives an error when it has to compare the id columns with text
// like "₹".
const canMatch = ({ q }) => !q || isId(q, 'pay_') || isId(q, 'ord_');

function readFilters(query) {
  return {
    status: readChoice(query, 'status', STATUSES),
    problem: readProblemCode(query, 'problem'),
    q: readText(query, 'q'),
    limit: readLimit(query),
    after: readCursor(query, ({ startedAt, paymentId }) =>
      isTime(startedAt) && isId(paymentId, 'pay_') ? { startedAt: new Date(startedAt), paymentId } : null,
    ),
  };
}

// The problems that name a payment. Until a check is done, the ones of an earlier check don't count.
const PROBLEMS_OF_PAYMENT = `
  FROM problem_records AS named
  JOIN problems ON problems.run_id = named.run_id AND problems.problem_no = named.problem_no
  JOIN runs ON runs.id = named.run_id AND runs.matching_state = 'done'
  WHERE named.run_id = payments.run_id AND named.kind = 'payment' AND named.record_id = payments.payment_id`;

async function findPage(pool, runId, { limit, ...filters }) {
  const { where, values } = makeConditions(runId, filters);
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
       (SELECT GROUP_CONCAT(DISTINCT problems.code) ${PROBLEMS_OF_PAYMENT}) AS problemCodes,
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
    payments: page.map(toJson),
    nextCursor: rows.length > limit ? makeCursor(positionOf(page.at(-1))) : null,
  };
}

const positionOf = ({ startedAt, paymentId }) => ({ startedAt, paymentId });

function toJson({ problemCodes, startedAt, updatedAt, ...row }) {
  const codes = problemCodes?.split(',') ?? [];
  return { ...row, problems: PROBLEM_CODES.filter((code) => codes.includes(code)), startedAt, updatedAt };
}

// Only fixed text goes into the SQL. Everything the visitor typed goes in as a value.
function makeConditions(runId, { status, problem, q, after }) {
  const conditions = ['payments.run_id = ?'];
  const values = [runId];
  if (status) {
    conditions.push('payments.status = ?');
    values.push(status);
  }
  if (problem) {
    conditions.push(`EXISTS (SELECT 1 ${PROBLEMS_OF_PAYMENT} AND problems.code = ?)`);
    values.push(problem);
  }
  if (q) {
    // Comparing both columns with OR would keep MySQL from using the index on either.
    conditions.push(isId(q, 'pay_') ? 'payments.payment_id = ?' : 'payments.order_id = ?');
    values.push(q);
  }
  if (after) {
    conditions.push('(payments.started_at < ? OR (payments.started_at = ? AND payments.payment_id < ?))');
    values.push(after.startedAt, after.startedAt, after.paymentId);
  }
  return { where: conditions.join(' AND '), values };
}
