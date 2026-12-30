// Turns problems into the shape of `/problems` in docs/api.md, in the order the numbers are given.
// `pool` can also be one connection, to read from the same snapshot as the caller.
export async function readProblems(pool, runId, problemNos) {
  if (problemNos.length === 0) return [];
  const [problems] = await pool.query(
    `SELECT problem_no AS problemNo, code, amount_paise AS amountPaise, reason
     FROM problems WHERE run_id = ? AND problem_no IN (?)`,
    [runId, problemNos],
  );
  // One query for all the records of all the problems. Only a record that is a line has the line's columns.
  const [records] = await pool.query(
    `SELECT records.problem_no AS problemNo, records.kind, records.record_id AS id,
       bank_lines.direction, bank_lines.amount_paise AS amountPaise, bank_lines.bank_reference AS bankReference,
       bank_lines.posted_at AS postedAt
     FROM problem_records AS records
     LEFT JOIN bank_lines
       ON records.kind = 'line' AND bank_lines.run_id = records.run_id AND bank_lines.line_id = records.record_id
     WHERE records.run_id = ? AND records.problem_no IN (?)
     ORDER BY bank_lines.posted_at, records.record_id`,
    [runId, problemNos],
  );
  const problemOf = new Map(problems.map((problem) => [problem.problemNo, problem]));
  const recordsOf = Map.groupBy(records, (record) => record.problemNo);
  return problemNos
    .filter((problemNo) => problemOf.has(problemNo))
    .map((problemNo) => toJson(problemOf.get(problemNo), recordsOf.get(problemNo) ?? []));
}

function toJson({ code, amountPaise, reason }, records) {
  const idsOf = (kind) => records.filter((record) => record.kind === kind).map((record) => record.id);
  return {
    code,
    amountPaise,
    reason,
    orderIds: idsOf('order'),
    paymentIds: idsOf('payment'),
    refundIds: idsOf('refund'),
    lines: records.filter((record) => record.kind === 'line').map(toLine),
  };
}

function toLine({ id, direction, amountPaise, bankReference, postedAt }) {
  return { lineId: id, direction, amountPaise, bankReference, postedAt };
}
