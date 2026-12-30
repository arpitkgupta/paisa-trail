import { runNotFound } from '../intake/errors.js';
import { isId } from '../intake/fields.js';

// Every endpoint that shows a run starts here. An id in the wrong format gets the same answer as an unknown one.
export async function findRun(pool, runId) {
  if (!isId(runId, 'run_')) throw runNotFound();
  const [[run]] = await pool.query('SELECT id, label, as_of AS asOf, created_at AS createdAt FROM runs WHERE id = ?', [
    runId,
  ]);
  if (!run) throw runNotFound();
  return run;
}
