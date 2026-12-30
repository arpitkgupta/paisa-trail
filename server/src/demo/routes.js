import express from 'express';
import { invalidJson, runNotFound } from '../intake/errors.js';
import { isId, readObject } from '../intake/fields.js';
import { parseJson } from '../intake/signed-body.js';
import { findDemoRun } from './records.js';

export function demoRoutes({ pool, demo, visitorOf }) {
  const router = express.Router();

  router.post('/api/demo/runs', express.raw({ type: () => true, limit: 1024, inflate: false }), async (req, res) => {
    // Another website can make its visitors' browsers send plain text here, but JSON only after asking us first.
    if (!req.is('application/json')) throw invalidJson('The body must be sent as application/json.');
    readObject(parseJson(req.body ?? Buffer.alloc(0)), 'The body');
    // This very process, at the port it was reached at. The Host header can't be used: the visitor writes it.
    const url = `http://127.0.0.1:${req.socket.localPort}`;
    res.status(201).json({ runId: await demo.start({ visitor: visitorOf(req), url, hasLeft: () => res.destroyed }) });
  });

  router.get('/api/demo/runs/:runId', async (req, res) => {
    const { runId } = req.params;
    const run = isId(runId, 'run_') ? await findDemoRun(pool, runId) : undefined;
    if (!run) throw runNotFound();
    const { state, startedAt, finishedAt, removedAt, planted, score } = run;
    res.json({ runId, state, startedAt, finishedAt, removedAt, planted, score });
  });

  return router;
}
