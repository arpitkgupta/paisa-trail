import { PROBLEM_CODES } from '../matching/codes.js';
import { findRun } from './runs.js';

const MESSAGE_STATES = ['waiting', 'done', 'parked'];
const PAYMENT_STATUSES = ['created', 'failed', 'paid'];

export function summaryRoute(pool) {
  return async (req, res) => {
    const run = await findRun(pool, req.params.runId);
    res.json({
      runId: run.id,
      label: run.label,
      asOf: run.asOf,
      createdAt: run.createdAt,
      messages: await countMessages(pool, run.id),
      payments: await addUpPayments(pool, run.id),
      ...(await readCheck(pool, run.id)),
    });
  };
}

async function countMessages(pool, runId) {
  const [rows] = await pool.query('SELECT state, COUNT(*) AS count FROM messages WHERE run_id = ? GROUP BY state', [
    runId,
  ]);
  const counts = new Map(rows.map((row) => [row.state, row.count]));
  return Object.fromEntries(MESSAGE_STATES.map((state) => [state, counts.get(state) ?? 0]));
}

async function addUpPayments(pool, runId) {
  const [rows] = await pool.query(
    'SELECT status, COUNT(*) AS count, SUM(amount_paise) AS amountPaise FROM payments WHERE run_id = ? GROUP BY status',
    [runId],
  );
  // MySQL's SUM comes back as text, and "10" + "20" would be "1020".
  const totals = new Map(rows.map((row) => [row.status, { count: row.count, amountPaise: Number(row.amountPaise) }]));
  const byStatus = Object.fromEntries(
    PAYMENT_STATUSES.map((status) => [status, totals.get(status) ?? { count: 0, amountPaise: 0 }]),
  );
  // Added up here, not asked for separately, so the total always matches its parts.
  const parts = Object.values(byStatus);
  return {
    count: parts.reduce((sum, part) => sum + part.count, 0),
    amountPaise: parts.reduce((sum, part) => sum + part.amountPaise, 0),
    byStatus,
  };
}

// One statement, so the state and the problems always belong to the same check. A run without problems still gives one
// row, with a code that is null.
async function readCheck(pool, runId) {
  const [rows] = await pool.query(
    `SELECT runs.matching_state AS state, runs.matched_at AS finishedAt, runs.money_at_risk_paise AS moneyAtRiskPaise,
       problems.code, COUNT(*) AS count, SUM(problems.amount_paise) AS amountPaise
     FROM runs LEFT JOIN problems ON problems.run_id = runs.id
     WHERE runs.id = ?
     GROUP BY runs.id, problems.code`,
    [runId],
  );
  // Only if the run was removed a moment ago.
  const { state, finishedAt, moneyAtRiskPaise } = rows[0] ?? { state: 'not_run' };
  // The old result stays in the tables until the new one replaces it, but it may no longer be true.
  if (state !== 'done') return { matching: { state, finishedAt: null }, moneyAtRiskPaise: null, problems: [] };
  const totals = new Map(rows.map((row) => [row.code, { count: row.count, amountPaise: Number(row.amountPaise) }]));
  return {
    matching: { state, finishedAt },
    moneyAtRiskPaise,
    problems: PROBLEM_CODES.map((code) => ({ code, ...(totals.get(code) ?? { count: 0, amountPaise: 0 }) })),
  };
}
