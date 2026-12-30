// These start the real programs, index.js and worker/run.js, each in a process of its own.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, paymentMessage, RUN_ID } from './helpers/examples.js';
import { messageRows, saveMessages, until } from './helpers/messages.js';
import { send, TEST_SECRET } from './helpers/server.js';

const SRC = path.resolve(import.meta.dirname, '..', 'src');
const STOP_ON_MESSAGE = pathToFileURL(path.join(import.meta.dirname, 'helpers', 'stop-on-message.js')).href;

let pool;
let port;

before(async () => {
  pool = await freshDatabase();
});
after(() => pool.end());

beforeEach(async () => {
  await pool.query('DELETE FROM runs');
  await addRun(pool);
  port = await freePort();
});

async function freePort() {
  const probe = net.createServer().listen(0);
  await once(probe, 'listening');
  const { port: free } = probe.address();
  probe.close();
  await once(probe, 'close');
  return free;
}

// Starts a program on the test database and waits until it prints `ready`.
async function startProgram(t, file, ready, env = {}) {
  const child = fork(path.join(SRC, file), {
    execArgv: ['--import', STOP_ON_MESSAGE],
    env: { ...process.env, PORT: port, DB_NAME: testDb.database, WEBHOOK_SECRET: TEST_SECRET, ...env },
    silent: true,
  });
  t.after(() => child.kill('SIGKILL'));
  child.output = '';
  child.stdout.on('data', (text) => (child.output += text));
  child.stderr.on('data', (text) => (child.output += text));
  await until(`${file} to print "${ready}"`, () => child.output.includes(ready));
  return child;
}

async function stopProgram(child) {
  child.send('stop');
  const [exitCode] = await once(child, 'exit');
  return exitCode;
}

const url = (address) => `http://localhost:${port}${address}`;
const allDone = async () => (await messageRows(pool)).every((row) => row.state === 'done');

test('the server takes a message, handles it, and closes cleanly', async (t) => {
  const server = await startProgram(t, 'index.js', 'API listening');

  assert.equal((await send(url('/webhooks/payments'), paymentMessage())).status, 200);
  await until('the payment to be there', allDone);

  const [[payment]] = await pool.query('SELECT status FROM payments WHERE run_id = ?', [RUN_ID]);
  assert.equal(payment.status, 'paid');
  assert.equal(await stopProgram(server), 0);
  assert.match(server.output, /Stopped/);
});

test('messages answered with 200 survive the server being killed', async (t) => {
  const server = await startProgram(t, 'index.js', 'API listening');
  const messages = Array.from({ length: 100 }, (_, i) => paymentMessage({ eventId: `evt_${100000 + i}` }));
  const answers = await Promise.all(messages.map((message) => send(url('/webhooks/payments'), message)));
  server.kill('SIGKILL');
  await once(server, 'exit');

  assert.ok(answers.every((answer) => answer.status === 200));
  assert.equal((await messageRows(pool)).length, 100);
  assert.equal(await allDone(), false, 'the kill came too late to prove anything');
  await startProgram(t, 'index.js', 'API listening');
  await until('every message to be handled', allDone);
});

test('without a database the server starts, says so, and closes cleanly', async (t) => {
  const server = await startProgram(t, 'index.js', 'API listening', { DB_PORT: '1' });
  await until('the worker to notice', () => server.output.includes('Worker: trying again'));

  const response = await fetch(url('/api/health'));

  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'DATABASE_DOWN');
  assert.equal((await send(url('/webhooks/payments'), paymentMessage())).status, 503);
  assert.equal(await stopProgram(server), 0);
});

test('a worker can run on its own', async (t) => {
  await saveMessages(pool, [paymentMessage()]);
  const worker = await startProgram(t, 'worker/run.js', 'Worker started');
  await until('the message to be handled', allDone);
  assert.equal(await stopProgram(worker), 0);
  assert.match(worker.output, /Worker stopped/);
});
