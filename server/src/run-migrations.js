import { createPool } from './database.js';
import { migrate } from './migrate.js';
import { loadSettings } from './settings.js';

let pool;
try {
  pool = createPool(loadSettings().db);
  const added = await migrate(pool);
  console.log(added.length > 0 ? `Applied: ${added.join(', ')}` : 'The database is up to date.');
} catch (error) {
  console.error(error.message || error.code);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
