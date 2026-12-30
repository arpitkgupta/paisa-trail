// Every bench script works in its own database, and nowhere else. It's emptied at the start and dropped at the end.
import { createPool } from '../../server/src/database.js';
import { migrate } from '../../server/src/migrate.js';
import { loadSettings } from '../../server/src/settings.js';

export const BENCH_DATABASE = 'paisa_trail_bench';

const { db } = loadSettings();
export const benchDb = { ...db, database: BENCH_DATABASE };

// The lock stops a second bench script from emptying the database under the first one. MySQL lets go of it by itself
// when the connection ends, also after a crash.
export async function openBenchDatabase() {
  const admin = createPool({ ...db, database: undefined });
  const connection = await admin.getConnection();
  const [[{ locked }]] = await connection.query('SELECT GET_LOCK(?, 0) AS locked', [BENCH_DATABASE]);
  if (locked !== 1) {
    connection.release();
    await admin.end();
    throw new Error('Another bench script is running. Wait for it to finish.');
  }
  const drop = () => connection.query('DROP DATABASE IF EXISTS ??', [BENCH_DATABASE]);
  return {
    async empty(migrationsFolder) {
      await drop();
      await connection.query('CREATE DATABASE ?? CHARACTER SET utf8mb4', [BENCH_DATABASE]);
      const pool = createPool(benchDb);
      await migrate(pool, migrationsFolder);
      return pool;
    },
    async close() {
      await drop();
      connection.release();
      await admin.end();
    },
  };
}
