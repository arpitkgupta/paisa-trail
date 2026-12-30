import express from 'express';
import { healthRoute } from './health.js';

export function createApp({ pool }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', healthRoute(pool));

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'There is nothing at this address.' } });
  });

  return app;
}
