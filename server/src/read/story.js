import { ApiError } from '../intake/errors.js';
import { isId } from '../intake/fields.js';
import { parseJson } from '../intake/signed-body.js';
import { readSnapshot } from '../snapshot.js';
import { readProblems } from './problem-rows.js';
import { findRun } from './runs.js';
import { makeEvents } from './story-events.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Everything is read from one snapshot, so a worker's change can't leave the parts of the story disagreeing.
export function storyRoute(pool) {
  return async (req, res) => {
    const { runId, paymentId } = req.params;
    res.json(await readSnapshot(pool, (connection) => readStory(connection, runId, paymentId)));
  };
}

async function readStory(connection, runId, paymentId) {
  const run = await findRun(connection, runId);
  const found = isId(paymentId, 'pay_') && (await findPayment(connection, runId, paymentId));
  if (!found) throw new ApiError(404, 'PAYMENT_NOT_FOUND', "This run doesn't have this payment.");
  const { payment, order, matchingState, refundDueDays } = found;

  // Until a check is finished, nothing of an earlier one is shown: it may not fit the records any more.
  const isChecked = matchingState === 'done';
  const lines = isChecked ? await readMatchedLines(connection, runId, paymentId) : [];
  const problems = isChecked ? await readProblemsOf(connection, runId, paymentId) : [];
  const refunds = await readRefunds(connection, runId, paymentId, refundDueDays, lines);
  const messages = await readMessages(connection, runId, paymentId);

  return {
    runId,
    asOf: run.asOf,
    matchingState,
    payment: {
      paymentId,
      orderId: payment.orderId,
      amountPaise: payment.amountPaise,
      method: payment.method,
      status: payment.status,
      orderStatus: order?.status ?? null,
      // They're sorted by createdAt, then refundId, so the last one is the one the payment list shows.
      refundStatus: refunds.at(-1)?.status ?? null,
      problems: [...new Set(problems.map((problem) => problem.code))],
      startedAt: payment.startedAt,
      updatedAt: payment.updatedAt,
      bankReference: payment.bankReference,
    },
    problems,
    refunds,
    otherPaymentIds: await readOtherPaymentIds(connection, runId, payment.orderId, paymentId),
    events: makeEvents({ payment, order, refunds, messages, lines, problems }),
    movements: await readMovements(connection, runId, paymentId),
  };
}

async function findPayment(connection, runId, paymentId) {
  const [[row]] = await connection.query(
    `SELECT
       runs.matching_state AS matchingState,
       runs.refund_due_days AS refundDueDays,
       payments.order_id AS orderId,
       payments.amount_paise AS amountPaise,
       payments.method,
       payments.status,
       payments.bank_reference AS bankReference,
       payments.started_at AS startedAt,
       payments.updated_at AS updatedAt,
       orders.status AS orderStatus,
       orders.amount_paise AS orderAmountPaise,
       orders.created_at AS orderCreatedAt,
       orders.updated_at AS orderUpdatedAt
     FROM payments
     JOIN runs ON runs.id = payments.run_id
     LEFT JOIN orders ON orders.run_id = payments.run_id AND orders.order_id = payments.order_id
     WHERE payments.run_id = ? AND payments.payment_id = ?`,
    [runId, paymentId],
  );
  if (!row) return undefined;
  const { matchingState, refundDueDays, orderStatus, orderAmountPaise, orderCreatedAt, orderUpdatedAt, ...payment } = row;
  const order = orderStatus && {
    orderId: payment.orderId,
    status: orderStatus,
    amountPaise: orderAmountPaise,
    createdAt: orderCreatedAt,
    updatedAt: orderUpdatedAt,
  };
  return { payment, order, matchingState, refundDueDays };
}

async function readMessages(connection, runId, paymentId) {
  const [rows] = await connection.query('SELECT body FROM messages WHERE run_id = ? AND payment_id = ?', [
    runId,
    paymentId,
  ]);
  return rows.map((row) => parseJson(row.body));
}

async function readRefunds(connection, runId, paymentId, refundDueDays, lines) {
  const [rows] = await connection.query(
    `SELECT refund_id AS refundId, amount_paise AS amountPaise, status, bank_reference AS bankReference,
       created_at AS createdAt, updated_at AS updatedAt
     FROM refunds WHERE run_id = ? AND payment_id = ?
     ORDER BY created_at, refund_id`,
    [runId, paymentId],
  );
  return rows.map((refund) => ({
    ...refund,
    dueAt: new Date(refund.createdAt.getTime() + refundDueDays * DAY_MS),
    // The lines are sorted by time, so this is the first credit.
    arrivedAt: lines.find((line) => line.refundId === refund.refundId)?.postedAt ?? null,
  }));
}

async function readMatchedLines(connection, runId, paymentId) {
  const [rows] = await connection.query(
    `SELECT line_id AS lineId, bank_lines.direction, bank_lines.amount_paise AS amountPaise,
       bank_lines.posted_at AS postedAt, line_matches.refund_id AS refundId, line_matches.matched_by AS matchedBy
     FROM line_matches JOIN bank_lines USING (run_id, line_id)
     WHERE run_id = ? AND line_matches.payment_id = ?
     ORDER BY bank_lines.posted_at, line_id`,
    [runId, paymentId],
  );
  return rows;
}

async function readProblemsOf(connection, runId, paymentId) {
  const [rows] = await connection.query(
    `SELECT problem_no AS problemNo FROM problem_records
     WHERE run_id = ? AND kind = 'payment' AND record_id = ?
     ORDER BY problem_no`,
    [runId, paymentId],
  );
  return readProblems(connection, runId, rows.map((row) => row.problemNo));
}

async function readOtherPaymentIds(connection, runId, orderId, paymentId) {
  const [rows] = await connection.query(
    `SELECT payment_id AS paymentId FROM payments
     WHERE run_id = ? AND order_id = ? AND payment_id <> ?
     ORDER BY started_at, payment_id`,
    [runId, orderId, paymentId],
  );
  return rows.map((row) => row.paymentId);
}

async function readMovements(connection, runId, paymentId) {
  // Minus comes first, so each movement reads from where the money left to where it went.
  const [rows] = await connection.query(
    `SELECT movements.id, movements.created_at AS at, movements.cause, movements.refund_id AS refundId,
       entries.account, entries.amount_paise AS amountPaise
     FROM movements JOIN entries ON entries.movement_id = movements.id
     WHERE movements.run_id = ? AND movements.payment_id = ?
     ORDER BY movements.id, entries.amount_paise, entries.account`,
    [runId, paymentId],
  );
  return [...Map.groupBy(rows, (row) => row.id).values()].map((sides) => ({
    at: sides[0].at,
    cause: sides[0].cause,
    refundId: sides[0].refundId || null,
    entries: sides.map(({ account, amountPaise }) => ({ account, amountPaise })),
  }));
}
