import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { createPool } from '../src/database.js';
import { limitEachVisitor } from '../src/crowd.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, order, paymentMessage, RUN_ID } from './helpers/examples.js';
import { until } from './helpers/messages.js';
import { send, startServer } from './helpers/server.js';

let pool;
before(async () => {
  pool = await freshDatabase();
  await addRun(pool);
});
after(() => pool.end());

// Says it will send 1 MB, sends a little and waits.
async function openUnfinished(t, url, signature) {
  const socket = net.connect(new URL(url).port, 'localhost');
  t.after(() => socket.destroy());
  await once(socket, 'connect');
  socket.write(`POST /feeds/orders HTTP/1.1\r\nHost: x\r\nX-Signature: ${signature}\r\nContent-Length: 1000000\r\n\r\n{`);
  return socket;
}

test('only 8 large bodies are read at once, and small messages still get in', async (t) => {
  const url = await startServer(t, { pool });
  const fake = `sha256=${'0'.repeat(64)}`;
  const sockets = await Promise.all(Array.from({ length: 8 }, () => openUnfinished(t, url, fake)));
  const orders = () => send(`${url}/feeds/orders`, { runId: RUN_ID, orders: [order()] });
  await until('the ninth to be refused', async () => (await orders()).status === 503);
  assert.equal((await orders()).body.error.code, 'SERVER_BUSY');
  assert.equal((await send(`${url}/webhooks/payments`, paymentMessage())).status, 200);

  sockets.forEach((socket) => socket.destroy());
  await until('a place to be free again', async () => (await orders()).status === 200);
});

test('without a signature nothing of the body is waited for', async (t) => {
  const url = await startServer(t, { pool });
  const socket = await openUnfinished(t, url, 'none');
  const [answer] = await once(socket, 'data');
  assert.match(String(answer), /^HTTP\/1.1 401/);
});

test('a full line for the read connections is answered with 503, and messages still get in', async (t) => {
  const readPool = createPool({ ...testDb, connectionLimit: 1, queueLimit: 1 });
  t.after(() => readPool.end());
  const url = await startServer(t, { pool, readPool });
  const held = await readPool.getConnection();
  const waiting = fetch(`${url}/api/runs/${RUN_ID}/summary`);
  let refused;
  await until('the line to be full', async () => {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(200) }).catch(() => null);
    refused = response && { status: response.status, retry: response.headers.get('Retry-After'), body: await response.json() };
    return refused;
  });
  assert.deepEqual([refused.status, refused.body.error.code, refused.retry], [503, 'SERVER_BUSY', '3']);
  assert.equal((await send(`${url}/webhooks/payments`, paymentMessage({ eventId: 'evt_Another1' }))).status, 200);
  held.release();
  assert.equal((await waiting).status, 200);
});

test('each visitor has a limit of their own, and it passes', async () => {
  const limit = limitEachVisitor({ networkOf: (req) => req.visitor, most: 2, windowMs: 100 });
  const ask = (visitor) => {
    let answer = 'let in';
    limit({ visitor }, { writeHead: (status) => (answer = status), end() {} }, () => {});
    return answer;
  };
  assert.deepEqual(['a', 'a', 'a', 'b'].map(ask), ['let in', 'let in', 429, 'let in']);
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(ask('a'), 'let in');
});
