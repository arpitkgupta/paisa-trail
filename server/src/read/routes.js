import express from 'express';
import { paymentsRoute } from './payments.js';
import { problemsRoute } from './problems.js';
import { storyRoute } from './story.js';
import { summaryRoute } from './summary.js';

export function readRoutes(pool) {
  const router = express.Router();
  router.get('/api/runs/:runId/summary', summaryRoute(pool));
  router.get('/api/runs/:runId/payments', paymentsRoute(pool));
  router.get('/api/runs/:runId/payments/:paymentId', storyRoute(pool));
  router.get('/api/runs/:runId/problems', problemsRoute(pool));
  return router;
}
