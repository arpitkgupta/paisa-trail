// Runs a worker on its own: node server/src/worker/run.js
// The API already has one inside it. Start more of these when the queue grows faster than one worker can empty it.
import { createPool } from '../database.js';
import { checkNextRun } from '../matching/check-run.js';
import { loadSettings, SettingsError } from '../settings.js';
import { updatePayment } from './update-payment.js';
import { startWorker } from './worker.js';

try {
  const pool = createPool(loadSettings().db);
  const stopWorker = startWorker({ pool, handle: updatePayment, check: checkNextRun });
  console.log('Worker started');

  const stop = async () => {
    await stopWorker();
    await pool.end();
    console.log('Worker stopped');
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  if (!(error instanceof SettingsError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
