import { readSnapshot } from '../snapshot.js';
import { readProblems } from './problem-rows.js';
import { makeCursor, readCursor, readLimit, readProblemCode } from './query.js';
import { findRun } from './runs.js';

export function problemsRoute(pool) {
  return async (req, res) => {
    const filters = {
      code: readProblemCode(req.query, 'code'),
      limit: readLimit(req.query),
      after: readCursor(req.query, ({ problemNo }) => (Number.isSafeInteger(problemNo) ? problemNo : null)),
    };
    // One snapshot, so a check that finishes now can't mix its problems with the old ones.
    res.json(
      await readSnapshot(pool, async (connection) => {
        const run = await findRun(connection, req.params.runId);
        return findPage(connection, run.id, filters);
      }),
    );
  };
}

// The check numbers the problems in the order they're shown: by code, then the largest amount first.
async function findPage(connection, runId, { code, limit, after }) {
  // One more than asked for, to know whether there's another page.
  const [rows] = await connection.query(
    `SELECT problems.problem_no AS problemNo
     FROM problems JOIN runs ON runs.id = problems.run_id
     WHERE problems.run_id = ? AND runs.matching_state = 'done' AND problems.problem_no > ?
       ${code ? 'AND problems.code = ?' : ''}
     ORDER BY problems.problem_no
     LIMIT ?`,
    [runId, after ?? 0, ...(code ? [code] : []), limit + 1],
  );
  const problemNos = rows.slice(0, limit).map((row) => row.problemNo);
  return {
    problems: await readProblems(connection, runId, problemNos),
    nextCursor: rows.length > limit ? makeCursor({ problemNo: problemNos.at(-1) }) : null,
  };
}
