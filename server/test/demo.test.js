import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPool } from '../src/database.js';
import { createDemo } from '../src/demo/demo.js';
import { removeOldRun } from '../src/demo/records.js';
import { createNetworkReader, createVisitorHash, toNetwork } from '../src/demo/visitor.js';
import { checkNextRun } from '../src/matching/check-run.js';
import { readSettings } from '../src/settings.js';
import { createDoorbell } from '../src/worker/doorbell.js';
import { updatePayment } from '../src/worker/update-payment.js';
import { startWorker } from '../src/worker/worker.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, paymentMessage, RUN_ID } from './helpers/examples.js';
import { saveMessages, until } from './helpers/messages.js';
import { startServer, TEST_SECRET } from './helpers/server.js';

const visitorHash = (addressHeader) =>
  createVisitorHash({ secret: TEST_SECRET, networkOf: createNetworkReader({ addressHeader }) });

const request = (remoteAddress, headers = {}) => ({
  socket: { remoteAddress },
  get: (name) => headers[name.toLowerCase()],
});

test('without the setting, headers change nothing about who a visitor is', () => {
  const visitorOf = visitorHash();
  const honest = visitorOf(request('203.0.113.5'));
  assert.match(honest, /^[0-9a-f]{64}$/);
  assert.equal(visitorOf(request('203.0.113.5', { 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '8.8.8.8' })), honest);
  assert.notEqual(visitorOf(request('203.0.113.6')), honest);
});

test('with the setting, only that header counts, and a broken one falls back to the socket', () => {
  const visitorOf = visitorHash('X-Real-IP');
  const direct = visitorHash();
  const proxy = '10.0.0.1';
  const first = visitorOf(request(proxy, { 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '1.1.1.1' }));
  assert.equal(first, direct(request('203.0.113.5')));
  assert.notEqual(first, visitorOf(request(proxy, { 'x-real-ip': '203.0.113.6' })));
  for (const broken of [undefined, '', 'me', '203.0.113.5, 1.1.1.1']) {
    assert.equal(visitorOf(request(proxy, { 'x-real-ip': broken })), direct(request(proxy)));
  }
});

test('an IPv6 /64 is one visitor, and IPv4 is the same in both spellings', () => {
  assert.equal(toNetwork('2001:db8:1:2:aaaa::1'), toNetwork('2001:0DB8:0001:0002::ffff'));
  assert.notEqual(toNetwork('2001:db8:1:2::1'), toNetwork('2001:db8:1:3::1'));
  assert.equal(toNetwork('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(toNetwork('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(toNetwork('::1'), '0:0:0:0::/64');
  assert.equal(toNetwork('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(toNetwork('203.0.113.5'), '203.0.113.5');
});

test('the header is an optional setting, and a wrong name is refused', () => {
  const env = {
    PORT: '1', WEBHOOK_SECRET: TEST_SECRET, DB_HOST: 'h', DB_PORT: '1', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'n',
  };
  assert.equal(readSettings(env).visitorAddressHeader, undefined);
  assert.equal(readSettings({ ...env, VISITOR_ADDRESS_HEADER: ' X-Real-IP ' }).visitorAddressHeader, 'X-Real-IP');
  assert.throws(() => readSettings({ ...env, VISITOR_ADDRESS_HEADER: 'a b' }), /VISITOR_ADDRESS_HEADER must be/);
});

let pool;
let programFolder;

before(async () => {
  pool = await freshDatabase();
  programFolder = await fs.mkdtemp(path.join(os.tmpdir(), 'paisa-trail-demo-'));
});
after(async () => {
  await pool.end();
  await fs.rm(programFolder, { recursive: true });
});
beforeEach(() => pool.query('DELETE FROM runs'));

// Writes a program that takes the simulator's place.
async function fakeSimulator(code) {
  const file = path.join(programFolder, `${crypto.randomUUID()}.mjs`);
  await fs.writeFile(file, code);
  return file;
}
const GOOD = `console.log('{"planted":3}'); console.log('{"score":{"found":2,"missed":1,"falseAlarms":0}}');`;
const NEVER_ENDS = 'setInterval(() => {}, 1000);';

// A server with a proxy in front, so a test can be any visitor.
async function startDemoServer(t, { simulator, timeLimitMs, itsPool = pool, wakeWorkers } = {}) {
  const demo = createDemo({ pool: itsPool, webhookSecret: TEST_SECRET, simulator, timeLimitMs });
  t.after(() => demo.stop());
  const networkOf = createNetworkReader({ addressHeader: 'X-Real-IP' });
  const visitorOf = createVisitorHash({ secret: TEST_SECRET, networkOf });
  const url = await startServer(t, { pool: itsPool, wakeWorkers, demo: { demo, visitorOf, networkOf } });
  return { url, demo };
}

async function press(url, address = '203.0.113.5', body = '{}') {
  const response = await fetch(`${url}/api/demo/runs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': address, 'X-Forwarded-For': crypto.randomInt(255) + '.1.1.1' }, body,
  });
  return { status: response.status, retryAfter: Number(response.headers.get('Retry-After')), body: await response.json() };
}
// Asks 100 times a second, so each time as somebody else: one visitor would reach the limit.
const look = async (url, runId) => {
  const headers = { 'X-Real-IP': `2001:db8:0:${crypto.randomInt(65536).toString(16)}::1` };
  return (await fetch(`${url}/api/demo/runs/${runId}`, { headers })).json();
};

async function untilOver(url, runId, limitMs = 10_000) {
  let run;
  await until(`${runId} to end`, async () => (run = await look(url, runId)).state !== 'running', limitMs);
  return run;
}

async function addOldDemoRun({ minutesAgo, visitor = 'a'.repeat(64), state = 'done' }) {
  const runId = `run_${crypto.randomBytes(16).toString('hex')}`;
  await addRun(pool, runId);
  await pool.query(
    'INSERT INTO demo_runs (run_id, visitor, state, started_at) VALUES (?, ?, ?, NOW(3) - INTERVAL ? MINUTE)',
    [runId, visitor, state, minutesAgo],
  );
  return runId;
}

test('two visitors get a run each, and the real simulator scores both', { timeout: 120_000 }, async (t) => {
  const doorbell = createDoorbell();
  const stopWorkers = [1, 2, 3, 4].map(() => startWorker({ pool, handle: updatePayment, check: checkNextRun, doorbell }));
  t.after(() => Promise.all(stopWorkers.map((stopWorker) => stopWorker())));
  const { url } = await startDemoServer(t, { wakeWorkers: doorbell.ring });

  const answers = await Promise.all([press(url, '203.0.113.5'), press(url, '203.0.113.6')]);
  assert.deepEqual(answers.map((answer) => answer.status), [201, 201]);
  const runIds = answers.map((answer) => answer.body.runId);
  const running = await look(url, runIds[0]);
  assert.deepEqual([running.state, running.score, running.finishedAt], ['running', null, null]);

  for (const runId of runIds) {
    const { startedAt, finishedAt, removedAt, ...rest } = await untilOver(url, runId, 90_000);
    assert.deepEqual(rest, { runId, state: 'done', planted: 65, score: { found: 65, missed: 0, falseAlarms: 0 } });
    assert.ok(finishedAt > startedAt);
    assert.equal(new Date(removedAt) - new Date(startedAt), 24 * 3600 * 1000);
    const summary = await (await fetch(`${url}/api/runs/${runId}/summary`)).json();
    assert.equal(summary.payments.count, 1000);
    assert.equal(summary.label, 'demo, 1,000 payments');
  }
  const [[{ shared }]] = await pool.query(
    `SELECT COUNT(*) AS shared FROM payments one JOIN payments other
     ON one.payment_id = other.payment_id AND one.run_id < other.run_id`,
  );
  assert.equal(shared, 0, 'each visitor has other payments');
});

test('50 presses at once by one visitor start one run', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(NEVER_ENDS) });
  const answers = await Promise.all(Array.from({ length: 50 }, () => press(url)));

  const started = answers.filter((answer) => answer.status === 201);
  assert.equal(started.length, 1);
  for (const { status, body, retryAfter } of answers.filter((answer) => answer !== started[0])) {
    assert.equal(status, 409);
    assert.equal(body.error.code, 'ALREADY_RUNNING');
    assert.equal(body.error.runId, started[0].body.runId);
    assert.ok(retryAfter > 0);
  }
});

test('50 visitors at once, on two servers, start two runs', async (t) => {
  // Its own pool and its own queue of requests, like another process.
  const otherPool = createPool(testDb);
  const simulator = await fakeSimulator(NEVER_ENDS);
  const servers = [await startDemoServer(t, { simulator }), await startDemoServer(t, { simulator, itsPool: otherPool })];
  t.after(() => otherPool.end());
  const answers = await Promise.all(Array.from({ length: 50 }, (_, i) => press(servers[i % 2].url, `203.0.113.${i}`)));

  assert.equal(answers.filter((answer) => answer.status === 201).length, 2);
  const refused = answers.filter((answer) => answer.status === 429);
  assert.equal(refused.length, 48);
  assert.ok(refused.every(({ body, retryAfter }) => body.error.code === 'TOO_MANY_RUNS' && retryAfter > 0 && !body.error.runId));
  const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM runs');
  assert.equal(count, 2, 'a refusal leaves nothing behind');
});

test('only 20 visitors wait in line, and the next ones hear so at once', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(NEVER_ENDS) });
  // Holding the lock that every press needs keeps the line standing still.
  const holder = await pool.getConnection();
  t.after(() => holder.release());
  await holder.query("SELECT GET_LOCK(CONCAT('demo_', MD5(DATABASE())), 5)");
  const inLine = Array.from({ length: 20 }, (_, i) => press(url, `203.0.113.${i}`));
  await sleep(500);
  const late = await Promise.race([press(url, '198.51.100.1'), sleep(3000)]);
  await holder.query("DO RELEASE_LOCK(CONCAT('demo_', MD5(DATABASE())))");

  assert.equal(late?.status, 429);
  assert.equal(late.body.error.code, 'TOO_MANY_RUNS');
  assert.equal((await Promise.all(inLine)).filter((answer) => answer.status === 201).length, 2);
});

test('a visitor who left while waiting gets no run', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(NEVER_ENDS) });
  const holder = await pool.getConnection();
  t.after(() => holder.release());
  await holder.query("SELECT GET_LOCK(CONCAT('demo_', MD5(DATABASE())), 5)");
  const first = press(url, '203.0.113.1');
  await sleep(200);
  const leaving = new AbortController();
  const left = fetch(`${url}/api/demo/runs`, {
    method: 'POST', body: '{}', signal: leaving.signal, headers: { 'Content-Type': 'application/json', 'X-Real-IP': '203.0.113.2' },
  });
  await sleep(200);
  leaving.abort();
  await assert.rejects(left);
  await sleep(200);
  await holder.query("DO RELEASE_LOCK(CONCAT('demo_', MD5(DATABASE())))");

  assert.equal((await first).status, 201);
  assert.equal((await press(url, '203.0.113.3')).status, 201, 'the second place is still free');
});

test("another website can't press the button through its visitors' browsers", async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(GOOD) });
  const response = await fetch(`${url}/api/demo/runs`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(response.status, 400);
});

test('a visitor gets 5 runs an hour, also when they failed, and others are not held up', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator('process.exit(3)') });
  for (let i = 0; i < 5; i += 1) {
    const { status, body } = await press(url);
    assert.equal(status, 201);
    assert.equal((await untilOver(url, body.runId)).state, 'failed');
  }
  const refused = await press(url);
  assert.equal(refused.status, 429);
  assert.ok(refused.retryAfter > 3500 && refused.retryAfter <= 3600);
  assert.match(refused.body.error.message, /5 runs in the last hour.*try again in (60 minutes|1 hour)/);
  assert.equal((await press(url, '203.0.113.6')).status, 201);

  await pool.query('UPDATE demo_runs SET started_at = started_at - INTERVAL 61 MINUTE');
  assert.equal((await press(url)).status, 201);
});

test('all visitors together get 60 runs in 24 hours', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(GOOD) });
  for (let i = 0; i < 60; i += 1) await addOldDemoRun({ minutesAgo: 23 * 60 });
  const refused = await press(url);
  assert.equal(refused.status, 429);
  assert.ok(refused.retryAfter > 3500 && refused.retryAfter <= 3600);
  await pool.query('UPDATE demo_runs SET started_at = started_at - INTERVAL 2 HOUR LIMIT 1');
  assert.equal((await press(url)).status, 201);
});

const TROUBLE = {
  'a crash': 'throw new Error("no")',
  'being killed': 'process.kill(process.pid, "SIGKILL")',
  'text that is not JSON': 'console.log("hello"); setInterval(() => {}, 1000);',
  'a score before the count': GOOD.split(';')[1],
  'a wrong score': 'console.log(\'{"planted":3}\'); console.log(\'{"score":{"found":-1,"missed":0,"falseAlarms":0}}\')',
  'an end without a score': 'console.log(\'{"planted":3}\')',
  'output without end': 'for (;;) process.stdout.write("x".repeat(9999)); ',
  'errors without end': 'setInterval(() => process.stderr.write("x".repeat(9999)), 1)',
  'a score, then a crash': `${GOOD} process.exitCode = 1;`,
  'never ending': NEVER_ENDS,
};
for (const [name, code] of Object.entries(TROUBLE)) {
  test(`the run is failed and the visitor can try again after: ${name}`, async (t) => {
    // Long enough for a busy laptop to start a program. Only the last case waits for it.
    const { url } = await startDemoServer(t, { simulator: await fakeSimulator(code), timeLimitMs: 4000 });
    const first = await press(url);
    const run = await untilOver(url, first.body.runId);
    assert.equal(run.state, 'failed');
    assert.equal(run.score, null);
    assert.ok(run.finishedAt);
    assert.equal((await press(url)).status, 201);
  });
}

test('the simulator gets the run, the address and the secret, and nothing else', async (t) => {
  const report = path.join(programFolder, 'report.json');
  const { url } = await startDemoServer(t, {
    simulator: await fakeSimulator(`import fs from 'node:fs';
      fs.writeFileSync(${JSON.stringify(report)}, JSON.stringify({ args: process.argv.slice(2), env: process.env })); ${GOOD}`),
  });
  const { body } = await press(url);
  assert.deepEqual((await untilOver(url, body.runId)).score, { found: 2, missed: 1, falseAlarms: 0 });

  const { args, env } = JSON.parse(await fs.readFile(report, 'utf8'));
  assert.deepEqual(args.slice(0, 6), ['demo', '--run', body.runId, '--url', url.replace('localhost', '127.0.0.1'), '--seed']);
  assert.equal(env.WEBHOOK_SECRET, TEST_SECRET);
  assert.deepEqual(Object.keys(env).filter((name) => /^DB_|PASSWORD/.test(name)), []);
});

test('stopping the server ends its simulators and marks their runs failed', async (t) => {
  const pidFile = path.join(programFolder, 'pid');
  const { url, demo } = await startDemoServer(t, {
    simulator: await fakeSimulator(`import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); ${NEVER_ENDS}`),
  });
  const { body } = await press(url);
  await until('the simulator to start', () => fs.readFile(pidFile, 'utf8').catch(() => ''));
  const pid = Number(await fs.readFile(pidFile, 'utf8'));
  process.kill(pid, 0);

  await demo.stop();
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  assert.equal((await look(url, body.runId)).state, 'failed');
  assert.equal((await press(url)).status, 503);
});

test('runs nobody looks after any more are marked failed: at a server start, and after 3 minutes', async (t) => {
  const left = await addOldDemoRun({ minutesAgo: 1, state: 'running' });
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(NEVER_ENDS) });
  assert.equal((await untilOver(url, left)).state, 'failed');

  const overdue = await addOldDemoRun({ minutesAgo: 3, state: 'running' });
  assert.equal((await look(url, overdue)).state, 'failed');
  await addOldDemoRun({ minutesAgo: 3, state: 'running' });
  await addOldDemoRun({ minutesAgo: 3, state: 'running' });
  assert.equal((await press(url)).status, 201, 'they hold up nobody');
});

test('a new run removes demo runs older than 24 hours, and nothing else', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(GOOD) });
  const old = [await addOldDemoRun({ minutesAgo: 1441 }), await addOldDemoRun({ minutesAgo: 9999 })];
  const recent = await addOldDemoRun({ minutesAgo: 1438 });
  await addRun(pool, RUN_ID, 'not a demo');
  await pool.query("UPDATE runs SET created_at = '2020-01-01'");
  await saveMessages(pool, [{ ...paymentMessage(), runId: old[0] }, paymentMessage()]);

  const { body } = await press(url);
  await until('the old runs to go', async () => (await pool.query('SELECT 1 FROM runs WHERE id IN (?)', [old]))[0].length === 0);
  const [runs] = await pool.query('SELECT id FROM runs');
  assert.deepEqual(runs.map((run) => run.id).sort(), [RUN_ID, recent, body.runId].sort());
  const [messages] = await pool.query('SELECT run_id FROM messages');
  assert.deepEqual(messages.map((message) => message.run_id), [RUN_ID]);

  await removeOldRun(pool, RUN_ID);
  assert.equal((await pool.query('SELECT 1 FROM runs WHERE id = ?', [RUN_ID]))[0].length, 1);
  assert.equal((await fetch(`${url}/api/demo/runs/${old[0]}`)).status, 404);
  assert.equal((await fetch(`${url}/api/demo/runs/${RUN_ID}`)).status, 404, 'a run that is not a demo');
  assert.equal((await fetch(`${url}/api/demo/runs/x`)).status, 404);
});

// Found by pressing 50 times while old runs were being removed: MySQL refused some presses as a deadlock.
test('a press does not wait for a run that is being removed', { timeout: 20_000 }, async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(NEVER_ENDS) });
  const old = await addOldDemoRun({ minutesAgo: 1500 });
  await addOldDemoRun({ minutesAgo: 100 });
  await saveMessages(pool, [{ ...paymentMessage(), runId: old }]);
  // Holding the old run's message keeps the removing busy halfway.
  const holder = await pool.getConnection();
  t.after(() => holder.release());
  await holder.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
  await holder.beginTransaction();
  await holder.query('SELECT id FROM messages WHERE run_id = ? FOR UPDATE', [old]);
  const removing = removeOldRun(pool, old);
  await sleep(300);

  const answer = await Promise.race([press(url), sleep(5000)]);
  const saved = answer && await Promise.race([
    saveMessages(pool, [{ ...paymentMessage(), runId: answer.body.runId }]).then(() => 'saved'), sleep(5000),
  ]);
  const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM runs WHERE id = ?', [old]);
  await holder.commit();
  await removing;
  assert.equal(count, 1, 'the removing was still going on');
  assert.equal(answer?.status, 201);
  assert.equal(saved, 'saved');
});

test('a wrong body is refused before anything starts', async (t) => {
  const { url } = await startDemoServer(t, { simulator: await fakeSimulator(GOOD) });
  const codeFor = async (body) => {
    const answer = await press(url, '203.0.113.5', body);
    return `${answer.status} ${answer.body.error.code}`;
  };
  assert.equal(await codeFor(''), '400 INVALID_JSON');
  assert.equal(await codeFor('{'), '400 INVALID_JSON');
  assert.equal(await codeFor('[]'), '400 INVALID_MESSAGE');
  assert.equal(await codeFor(JSON.stringify({ a: 'x'.repeat(1024) })), '413 BODY_TOO_LARGE');
  assert.equal((await pool.query('SELECT 1 FROM runs'))[0].length, 0);
});

test('only the demo folder knows about demo runs, so the matching cannot read a score', async () => {
  const src = path.resolve(import.meta.dirname, '..', 'src');
  const files = (await fs.readdir(src, { recursive: true })).filter((file) => file.endsWith('.js'));
  assert.ok(files.length > 30);
  for (const file of files) {
    const code = await fs.readFile(path.join(src, file), 'utf8');
    assert.doesNotMatch(code, /from '[^']*sim\//, file);
    if (path.dirname(file) !== 'demo') assert.doesNotMatch(code, /demo_runs/, file);
  }
});
