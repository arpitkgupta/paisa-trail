import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp } from './app.js';
import { createPool, createReadPool } from './database.js';
import { createDemo } from './demo/demo.js';
import { createNetworkReader, createVisitorHash } from './demo/visitor.js';
import { checkNextRun } from './matching/check-run.js';
import { loadSettings, SettingsError } from './settings.js';
import { createDoorbell } from './worker/doorbell.js';
import { updatePayment } from './worker/update-payment.js';
import { startWorker } from './worker/worker.js';

// Several, because most of a worker's time goes on waiting for the database.
const WORKERS = 4;

// A request has to be here completely by then. Otherwise someone could open many and never finish them.
const TIME_TO_SEND = { requestTimeout: 15_000, connectionsCheckingInterval: 5_000 };

// Made by `npm run build`. While developing it may not exist: then Vite shows the page.
const WEB_FOLDER = path.resolve(import.meta.dirname, '..', '..', 'web', 'dist');

function start() {
  const settings = loadSettings();
  const pool = createPool(settings.db);
  const readPool = createReadPool(settings.db);
  const doorbell = createDoorbell();
  const demo = createDemo({ pool, webhookSecret: settings.webhookSecret });
  const networkOf = createNetworkReader({ addressHeader: settings.visitorAddressHeader });
  const visitorOf = createVisitorHash({ secret: settings.webhookSecret, networkOf });
  const app = createApp({
    pool,
    readPool,
    webhookSecret: settings.webhookSecret,
    wakeWorkers: doorbell.ring,
    webFolder: fs.existsSync(WEB_FOLDER) ? WEB_FOLDER : undefined,
    demo: { demo, visitorOf, networkOf },
  });
  const server = http.createServer(TIME_TO_SEND, app).listen(settings.port, () => {
    console.log(`API listening on http://localhost:${server.address().port}`);
  });
  const stopWorkers = Array.from({ length: WORKERS }, () =>
    startWorker({ pool, handle: updatePayment, check: checkNextRun, doorbell }),
  );

  // Finish the requests and the work in hand, and only then close the database.
  // "once" means a second Ctrl+C ends the process straight away.
  const stop = async () => {
    // First, because a simulator that goes on sending would keep the server open.
    await demo.stop();
    await new Promise((resolve) => server.close(resolve));
    await Promise.all(stopWorkers.map((stopWorker) => stopWorker()));
    await Promise.all([pool.end(), readPool.end()]);
    console.log('Stopped');
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

try {
  start();
} catch (error) {
  if (!(error instanceof SettingsError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
