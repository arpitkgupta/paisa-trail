import express from 'express';
import { createGate } from '../crowd.js';
import { saveBankLinesRoute } from './bank-lines.js';
import { askForCheckRoute } from './check.js';
import { saveMessageRoute } from './messages.js';
import { saveOrdersRoute } from './orders.js';
import { startRunRoute } from './runs.js';
import { signedBody } from './signed-body.js';

const KB = 1024;
const LARGE_BODIES_AT_ONCE = 8;

export function intakeRoutes({ pool, webhookSecret: secret, wakeWorkers }) {
  const router = express.Router();
  const large = { limit: 1024 * KB, secret, gate: createGate(LARGE_BODIES_AT_ONCE) };
  router.post('/feeds/runs', signedBody({ limit: 16 * KB, secret }), startRunRoute(pool));
  router.post('/feeds/orders', signedBody(large), saveOrdersRoute(pool));
  router.post('/feeds/bank-lines', signedBody(large), saveBankLinesRoute(pool));
  router.post('/webhooks/payments', signedBody({ limit: 16 * KB, secret }), saveMessageRoute(pool, wakeWorkers));
  router.post('/feeds/check', signedBody({ limit: 16 * KB, secret }), askForCheckRoute(pool, wakeWorkers));
  return router;
}
