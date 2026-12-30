// MySQL refuses a statement over its size limit, so long lists go in parts.
const ROWS_AT_ONCE = 5000;

// Puts what compareRecords returned in place of the run's old result. The caller's transaction makes it all or nothing.
export async function saveResult(connection, runId, { matches, problems, moneyAtRiskPaise }) {
  await connection.query('DELETE FROM line_matches WHERE run_id = ?', [runId]);
  // Their problem_records go with them.
  await connection.query('DELETE FROM problems WHERE run_id = ?', [runId]);
  await insertRows(
    connection,
    'INSERT INTO line_matches (run_id, line_id, payment_id, refund_id, matched_by) VALUES ?',
    matches.map((match) => [runId, match.lineId, match.paymentId, match.refundId, match.matchedBy]),
  );
  // Numbered from 1 in their sorted order, which is also the order the page shows them in.
  await insertRows(
    connection,
    'INSERT INTO problems (run_id, problem_no, code, amount_paise, reason) VALUES ?',
    problems.map((problem, i) => [runId, i + 1, problem.code, problem.amountPaise, problem.reason]),
  );
  await insertRows(
    connection,
    'INSERT INTO problem_records (run_id, problem_no, kind, record_id) VALUES ?',
    problems.flatMap((problem, i) => recordsOf(problem).map(([kind, id]) => [runId, i + 1, kind, id])),
  );
  await connection.query(
    "UPDATE runs SET matching_state = 'done', matched_at = NOW(3), money_at_risk_paise = ? WHERE id = ?",
    [moneyAtRiskPaise, runId],
  );
}

const recordsOf = (problem) => [
  ...problem.orderIds.map((id) => ['order', id]),
  ...problem.paymentIds.map((id) => ['payment', id]),
  ...problem.refundIds.map((id) => ['refund', id]),
  ...problem.lineIds.map((id) => ['line', id]),
];

async function insertRows(connection, sql, rows) {
  for (let i = 0; i < rows.length; i += ROWS_AT_ONCE) {
    await connection.query(sql, [rows.slice(i, i + ROWS_AT_ONCE)]);
  }
}
