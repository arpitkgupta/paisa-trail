import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { before, after, test } from 'node:test';
import { createPool } from '../src/database.js';
import { testDb } from './helpers/database.js';
import { startServer } from './helpers/server.js';

let webFolder;
let pool;

before(async () => {
  webFolder = await fs.mkdtemp(path.join(os.tmpdir(), 'paisa-trail-web-'));
  await fs.mkdir(path.join(webFolder, 'assets'));
  await fs.writeFile(path.join(webFolder, 'index.html'), '<title>Paisa Trail</title>');
  await fs.writeFile(path.join(webFolder, 'assets', 'app-1a2b.js'), 'let page;');
  pool = createPool(testDb);
});
after(async () => {
  await pool.end();
  await fs.rm(webFolder, { recursive: true });
});

test('every address of the page gets the page, so links can be copied and reloaded', async (t) => {
  const address = await startServer(t, { pool, webFolder });
  for (const [place, status] of [
    ['/', 200],
    ['/runs/run_abc123', 200],
    ['/runs/run_abc123/payments?status=paid', 200],
    ['/runs/run_abc123/payments/pay_abc123', 200],
    ['/runs/run_abc123/unmatched', 200],
    ['/demo/run_abc123', 200],
    ['/demo', 404],
    ['/runs/run_abc123/other', 404],
    ['/nothing-here', 404],
  ]) {
    const response = await fetch(address + place);
    assert.equal(response.status, status, place);
    assert.match(await response.text(), /Paisa Trail/, place);
    assert.equal(response.headers.get('cache-control'), 'no-cache', place);
  }
});

test('an unknown API address or file never gets the page', async (t) => {
  const address = await startServer(t, { pool, webFolder });
  for (const place of ['/api/nothing', '/api', '/webhooks/payments', '/feeds/x', '/assets/old.js']) {
    const response = await fetch(address + place);
    assert.equal(response.status, 404, place);
    assert.equal((await response.json()).error.code, 'NOT_FOUND', place);
  }
});

test('built files may be kept, and the safety headers are always there', async (t) => {
  const address = await startServer(t, { pool, webFolder });
  const response = await fetch(`${address}/assets/app-1a2b.js`);
  assert.match(response.headers.get('cache-control'), /max-age=31536000, immutable/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('a file outside the folder can not be reached', async (t) => {
  const outside = `${webFolder}-private.txt`;
  await fs.writeFile(outside, 'private');
  t.after(() => fs.rm(outside));
  const name = path.basename(outside);
  const address = await startServer(t, { pool, webFolder });
  for (const place of [`/..%2f${name}`, `/assets/..%2f..%2f${name}`, `/..%5c${name}`, `/assets/..%5c..%5c${name}`]) {
    const response = await fetch(address + place);
    assert.notEqual(response.status, 200, place);
    assert.doesNotMatch(await response.text(), /private/, place);
  }
});
