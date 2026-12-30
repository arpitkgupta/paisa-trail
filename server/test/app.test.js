import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPool } from '../src/database.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { startServer } from './helpers/server.js';

test('health says the database is up when it answers', async (t) => {
  const pool = await freshDatabase();
  t.after(() => pool.end());
  const address = await startServer(t, { pool });

  const response = await fetch(`${address}/api/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', database: 'up' });
});

test('health says so when the database is down', async (t) => {
  // Nothing listens on port 1, so this acts like a stopped MySQL without stopping the real one.
  const pool = createPool({ ...testDb, port: 1 });
  t.after(() => pool.end());
  const address = await startServer(t, { pool });

  const response = await fetch(`${address}/api/health`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: { code: 'DATABASE_DOWN', message: 'The database is not answering.' },
  });
});

test('an unknown address gets a 404 in the agreed error shape', async (t) => {
  const pool = createPool(testDb);
  t.after(() => pool.end());
  const address = await startServer(t, { pool });

  const response = await fetch(`${address}/nothing-here`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: 'NOT_FOUND', message: 'There is nothing at this address.' },
  });
});
