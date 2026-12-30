import { isQueueFull } from './database.js';

export function healthRoute(pool) {
  return async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (error) {
      if (isQueueFull(error)) throw error;
      console.error(`Health check: the database did not answer (${error.code})`);
      res.status(503).json({ error: { code: 'DATABASE_DOWN', message: 'The database is not answering.' } });
    }
  };
}
