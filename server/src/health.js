export function healthRoute(pool) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (error) {
      console.error(`Health check: the database did not answer (${error.code})`);
      res.status(503).json({ error: { code: 'DATABASE_DOWN', message: 'The database is not answering.' } });
    }
  };
}
