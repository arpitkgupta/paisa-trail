// The same API and workers as server/src/index.js, but with a chosen number of workers: node api-with-workers.mjs <workers>
// server/src/index.js always starts 4. Everything imported here is the server's own code, with its own settings.
import { createApp } from '../../server/src/app.js';
import { createPool } from '../../server/src/database.js';
import { checkNextRun } from '../../server/src/matching/check-run.js';
import { loadSettings } from '../../server/src/settings.js';
import { createDoorbell } from '../../server/src/worker/doorbell.js';
import { updatePayment } from '../../server/src/worker/update-payment.js';
import { startWorker } from '../../server/src/worker/worker.js';

const { db, port, webhookSecret } = loadSettings();
const pool = createPool(db);
const doorbell = createDoorbell();
createApp({ pool, webhookSecret, wakeWorkers: doorbell.ring }).listen(port, (error) => {
  if (error) throw error;
});
for (let i = 0; i < Number(process.argv[2]); i += 1) {
  startWorker({ pool, handle: updatePayment, check: checkNextRun, doorbell });
}
