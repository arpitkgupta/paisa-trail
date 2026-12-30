import express from 'express';
import { paymentsRoute } from './payments.js';
import { summaryRoute } from './summary.js';

export function readRoutes(pool) {
  const router = express.Router();
  router.get('/api/runs/:runId/summary', summaryRoute(pool));
  router.get('/api/runs/:runId/payments', paymentsRoute(pool));
  return router;
}
