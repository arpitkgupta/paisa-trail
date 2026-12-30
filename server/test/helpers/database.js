import { createPool } from '../../src/database.js';
import { migrate } from '../../src/migrate.js';
import { loadSettings } from '../../src/settings.js';

const settings = loadSettings();

export const testDb = { ...settings.db, database: testDatabaseName() };

function testDatabaseName() {
  const name = process.env.TEST_DB_NAME ?? 'paisa_trail_test';
  // Tests delete this database, so a wrong setting must never point at a real one.
  if (!/^paisa_trail_test[a-z0-9_]*$/.test(name)) {
    throw new Error('TEST_DB_NAME must start with paisa_trail_test');
  }
  return name;
}

// Gives a test file an empty database. Pass { migrated: false } to get it with no tables.
export async function freshDatabase({ migrated = true } = {}) {
  const admin = createPool({ ...settings.db, database: undefined });
  try {
    await admin.query('DROP DATABASE IF EXISTS ??', [testDb.database]);
    await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4', [testDb.database]);
  } finally {
    await admin.end();
  }
  const pool = createPool(testDb);
  if (migrated) await migrate(pool);
  return pool;
}
