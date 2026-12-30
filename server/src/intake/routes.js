import express from 'express';
import { saveBankLinesRoute } from './bank-lines.js';
import { askForCheckRoute } from './check.js';
import { saveMessageRoute } from './messages.js';
import { saveOrdersRoute } from './orders.js';
import { startRunRoute } from './runs.js';
import { signedBody } from './signed-body.js';

const KB = 1024;

export function intakeRoutes({ pool, webhookSecret: secret, wakeWorkers }) {
  const router = express.Router();
  router.post('/feeds/runs', signedBody({ limit: 16 * KB, secret }), startRunRoute(pool));
  router.post('/feeds/orders', signedBody({ limit: 1024 * KB, secret }), saveOrdersRoute(pool));
  router.post('/feeds/bank-lines', signedBody({ limit: 1024 * KB, secret }), saveBankLinesRoute(pool));
  router.post('/webhooks/payments', signedBody({ limit: 16 * KB, secret }), saveMessageRoute(pool, wakeWorkers));
  router.post('/feeds/check', signedBody({ limit: 16 * KB, secret }), askForCheckRoute(pool, wakeWorkers));
  return router;
}
