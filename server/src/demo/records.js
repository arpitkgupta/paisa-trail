// Everything the demo reads from and writes to the database.
import { ApiError } from '../intake/errors.js';

export const PAYMENTS = 1000;
export const TIME_LIMIT_SECONDS = 180;
const KEPT_HOURS = 24;
const VISITOR_RUNS_IN_HOUR = 5;
const RUNNING_TOGETHER = 2;
const RUNS_TOGETHER_IN_DAY = 60;
// A run takes about this long.
const USUAL_RUN_SECONDS = 20;
const LOCK_WAIT_SECONDS = 10;

// The limits say no. The answer has a Retry-After header, and names the visitor's own run when that's the reason.
class LimitError extends ApiError {
  constructor(status, code, message, { retryAfterSeconds, runId }) {
    super(status, code, message);
    this.retryAfterSeconds = retryAfterSeconds;
    this.runId = runId;
  }
}

// Checks the limits and adds the run while holding one lock for the whole database, so no other request, also in another
// server process, can slip in between the two.
export async function addDemoRun(pool, { runId, visitor }) {
  await holdingLock(pool, async (connection) => {
    const runs = await readLastDay(connection);
    await failRuns(connection, runs.filter(isOverdue));
    checkLimits(runs, visitor);
    await connection.beginTransaction();
    await connection.query('INSERT INTO runs (id, label, as_of) VALUES (?, ?, NOW(3))', [
      runId,
      `demo, ${PAYMENTS.toLocaleString('en-IN')} payments`,
    ]);
    await connection.query('INSERT INTO demo_runs (run_id, visitor) VALUES (?, ?)', [runId, visitor]);
    await connection.commit();
  });
}

// MySQL's named locks belong to a connection and hold up only those who ask for the same name.
// Locking the rows instead can't work for the first run: there is no row yet.
async function holdingLock(pool, work) {
  const connection = await pool.getConnection();
  try {
    // The name counts for the whole MySQL server, so the database's name is in it.
    const name = "CONCAT('demo_', MD5(DATABASE()))";
    const [[{ isMine }]] = await connection.query(`SELECT GET_LOCK(${name}, ?) AS isMine`, [LOCK_WAIT_SECONDS]);
    if (isMine !== 1) throw new ApiError(503, 'DATABASE_DOWN', 'The database is too busy. Please try again in a minute.');
    try {
      await work(connection);
    } finally {
      await connection.query(`DO RELEASE_LOCK(${name})`);
    }
    connection.release();
  } catch (error) {
    // Closing it undoes an open transaction and gives the lock back. A refusal leaves nothing to undo.
    if (error instanceof LimitError) connection.release();
    else connection.destroy();
    throw error;
  }
}

const AGE = 'TIMESTAMPDIFF(SECOND, started_at, NOW(3)) AS age';

// The newest first. There are never many.
async function readLastDay(connection) {
  const [runs] = await connection.query(
    `SELECT run_id AS runId, visitor, state, ${AGE}
     FROM demo_runs WHERE started_at > NOW(3) - INTERVAL 24 HOUR ORDER BY started_at DESC`,
  );
  return runs;
}

// Nobody is looking after such a run any more: its server stopped, or lost the database at the wrong moment.
const isOverdue = (run) => run.state === 'running' && run.age >= TIME_LIMIT_SECONDS;

function checkLimits(runs, visitor) {
  const own = runs.filter((run) => run.visitor === visitor);
  const running = runs.filter((run) => run.state === 'running' && !isOverdue(run));

  const ownRunning = running.find((run) => run.visitor === visitor);
  if (ownRunning) {
    throw new LimitError(409, 'ALREADY_RUNNING', "Your demo run isn't finished yet. Watch that one first.", {
      runId: ownRunning.runId,
      retryAfterSeconds: USUAL_RUN_SECONDS,
    });
  }
  const ownInHour = own.filter((run) => run.age < 3600);
  if (ownInHour.length >= VISITOR_RUNS_IN_HOUR) {
    refuse(
      `You have started ${VISITOR_RUNS_IN_HOUR} runs in the last hour, which is the limit.`,
      3600 - ownInHour[VISITOR_RUNS_IN_HOUR - 1].age,
    );
  }
  if (runs.length >= RUNS_TOGETHER_IN_DAY) {
    refuse('The demo has reached its limit for today.', 86_400 - runs[RUNS_TOGETHER_IN_DAY - 1].age);
  }
  if (running.length >= RUNNING_TOGETHER) refuse('Other people are using the demo right now.', USUAL_RUN_SECONDS);
}

function refuse(reason, seconds) {
  const retryAfterSeconds = Math.max(1, Math.ceil(seconds));
  throw new LimitError(429, 'TOO_MANY_RUNS', `${reason} Please try again in ${inWords(retryAfterSeconds)}.`, {
    retryAfterSeconds,
  });
}

function inWords(seconds) {
  const [amount, unit] = seconds < 60 ? [seconds, 'second']
    : seconds < 3600 ? [Math.ceil(seconds / 60), 'minute']
      : [Math.ceil(seconds / 3600), 'hour'];
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`;
}

// At the start of a server no simulator can be running for it yet.
export async function failUnfinishedRuns(pool) {
  const [runs] = await pool.query("SELECT run_id AS runId FROM demo_runs WHERE state = 'running'");
  await failRuns(pool, runs);
}

// Named one by one. An UPDATE that searches by state would lock every row, also those that are being removed, and MySQL
// ends such a tangle by refusing one of the two.
async function failRuns(connection, runs) {
  for (const { runId } of runs) await finishDemoRun(connection, runId, null);
}

export const savePlanted = (pool, runId, planted) =>
  pool.query("UPDATE demo_runs SET planted = ? WHERE run_id = ? AND state = 'running'", [planted, runId]);

// A run that was already marked `failed` stays that way.
export const finishDemoRun = (pool, runId, score) =>
  pool.query(
    "UPDATE demo_runs SET state = ?, result = ?, finished_at = NOW(3) WHERE run_id = ? AND state = 'running'",
    [score ? 'done' : 'failed', score && JSON.stringify(score), runId],
  );

export async function findDemoRun(pool, runId) {
  const run = await readDemoRun(pool, runId);
  if (!run || !isOverdue(run)) return run;
  await failRuns(pool, [run]);
  return readDemoRun(pool, runId);
}

async function readDemoRun(pool, runId) {
  const [[run]] = await pool.query(
    `SELECT run_id AS runId, state, started_at AS startedAt, finished_at AS finishedAt,
       started_at + INTERVAL ${KEPT_HOURS} HOUR AS removedAt, planted, result AS score, ${AGE}
     FROM demo_runs WHERE run_id = ?`,
    [runId],
  );
  return run;
}

export async function findOldRuns(pool) {
  const [rows] = await pool.query(
    `SELECT run_id AS runId FROM demo_runs WHERE started_at <= NOW(3) - INTERVAL ${KEPT_HOURS} HOUR ORDER BY started_at`,
  );
  return rows.map((row) => row.runId);
}

// Everything in the run goes with it. A run that isn't in demo_runs is never touched, whatever id comes in.
// With MySQL's normal level, removing also locks the gaps between rows, and new runs and their messages have to wait.
export async function removeOldRun(pool, runId) {
  const connection = await pool.getConnection();
  try {
    // Only for the next statement, which is a transaction of its own.
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.query(
      `DELETE FROM runs WHERE id = ? AND EXISTS (
         SELECT 1 FROM demo_runs WHERE run_id = runs.id AND started_at <= NOW(3) - INTERVAL ${KEPT_HOURS} HOUR)`,
      [runId],
    );
    connection.release();
  } catch (error) {
    connection.destroy();
    throw error;
  }
}
