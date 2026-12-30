import { describeForLog } from '../intake/errors.js';
import { compareRecords } from './compare-records.js';
import { readRecords } from './read-records.js';
import { saveResult } from './save-result.js';

const MAX_TRIES = 2;

// Runs one check that was asked for, if there is one. The run's row is the queue, like a message's row is.
// Returns 'checked', 'nothing', or 'busy' when somebody else is holding every run that is ready.
export async function checkNextRun(pool, compare = compareRecords) {
  const runIds = await findReadyRuns(pool);
  for (const runId of runIds) {
    if (await checkWithRetry(pool, runId, compare)) return 'checked';
  }
  return runIds.length > 0 ? 'busy' : 'nothing';
}

// The rule for "ready": a check was asked for and no message is waiting. Parked messages don't hold it up.
const IS_READY = `runs.matching_state = 'waiting'
  AND NOT EXISTS (SELECT 1 FROM messages WHERE messages.run_id = runs.id AND messages.state = 'waiting')`;

// Only looks, without a lock. Locking while searching could also lock runs that aren't ready.
async function findReadyRuns(pool) {
  const [rows] = await pool.query(`SELECT id FROM runs WHERE ${IS_READY} ORDER BY created_at, id`);
  return rows.map((row) => row.id);
}

// Tried once more, because a lost connection or a deadlock passes. A check that fails again would keep failing: the
// records are the same. So it's given up, the page says "not checked", and asking for a check starts it afresh.
// Returns false when another worker has the run.
async function checkWithRetry(pool, runId, compare) {
  for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
    try {
      return await checkRun(pool, runId, compare);
    } catch (error) {
      console.error(`Check of ${runId} failed, try ${attempt} of ${MAX_TRIES}\n${describeForLog(error)}`);
    }
  }
  // When the database is down this fails too, and the check stays asked for.
  await pool.query("UPDATE runs SET matching_state = 'not_run' WHERE id = ? AND matching_state = 'waiting'", [runId]);
  return true;
}

// One transaction, holding the run's row from the first read to the last write. No other worker can check the run then,
// and a crash leaves the old result and the question as they were. New records for this run also wait: MySQL
// locks the run's row for every row that points at it.
async function checkRun(pool, runId, compare) {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    const run = await lockRun(connection, runId);
    if (run) await saveResult(connection, runId, compare({ ...run, ...(await readRecords(connection, runId)) }));
    await connection.commit();
    connection.release();
    return Boolean(run);
  } catch (error) {
    // Closing the connection makes MySQL undo the transaction, also when the connection is what broke.
    connection.destroy();
    throw error;
  }
}

async function lockRun(connection, runId) {
  const [[run]] = await connection.query(
    `SELECT as_of AS asOf, refund_due_days AS refundDueDays FROM runs WHERE id = ? AND ${IS_READY}
     FOR UPDATE OF runs SKIP LOCKED`,
    [runId],
  );
  return run;
}
