import { runNotFound } from './errors.js';
import { readId, readObject } from './fields.js';

// Only notes that a check was asked for. A worker runs it once the run's messages are handled.
// If a check of this run is going on, this waits for it to finish, and then a new one follows.
export function askForCheckRoute(pool, wakeWorkers) {
  return async (req, res) => {
    const runId = readId(readObject(req.json, 'The body'), 'runId', 'run_');
    const [result] = await pool.query("UPDATE runs SET matching_state = 'waiting' WHERE id = ?", [runId]);
    // The rows it found, also when the run was already waiting and nothing changed.
    if (result.affectedRows === 0) throw runNotFound();
    res.status(202).json({ accepted: true });
    wakeWorkers();
  };
}
