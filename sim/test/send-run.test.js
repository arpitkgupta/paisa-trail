import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { generate } from '../src/generate.js';
import { planDeliveries } from '../src/plan-deliveries.js';
import { sendRun } from '../src/send-run.js';
import { RefusedError } from '../src/signed-post.js';
import { startReceiver } from './helpers/receiver.js';

const SECRET = 'a-secret-only-for-tests-0123456789abcdef';
const CLI = path.join(import.meta.dirname, '..', 'src', 'cli.js');
const { data } = generate({ payments: 600 });
const small = generate({ payments: 20 }).data;

const eventIds = (requests) => requests.map((request) => request.json.eventId);
const send = (records, receiver, options = {}) =>
  sendRun(records, { url: receiver.url, secret: SECRET, seed: 42, timeScale: 0, ...options });

test('the receiver sees every message, the planned duplicates and a wrong order', async (t) => {
  const receiver = await startReceiver(t);
  const result = await send(data, receiver);

  const plan = planDeliveries(data.messages, 42);
  const plannedDuplicates = plan.filter((delivery) => delivery.isDuplicate).map((d) => d.message.eventId);
  const seen = eventIds(receiver.sentTo('/webhooks/payments'));
  const allIds = data.messages.map((message) => message.eventId);
  const timesSeen = Map.groupBy(seen, (eventId) => eventId);

  assert.ok(allIds.every((eventId) => timesSeen.has(eventId)), 'every message arrived');
  const seenTwice = allIds.filter((eventId) => timesSeen.get(eventId).length === 2);
  assert.deepEqual(seenTwice.sort(), plannedDuplicates.sort());
  assert.ok(plannedDuplicates.length > 50);
  assert.equal(seen.length, allIds.length + plannedDuplicates.length);
  assert.notDeepEqual([...timesSeen.keys()], allIds, 'not in the order things happened');
  assert.deepEqual(result, {
    runId: 'run_TestReceiver01',
    planned: plan.length,
    delivered: plan.length,
    answeredDuplicate: plannedDuplicates.length,
    sentAgain: 0,
    failures: [],
  });
});

test('one payment can hear that it was paid before it hears that it was created', () => {
  const place = new Map();
  planDeliveries(data.messages, 42).forEach(({ message }, i) => {
    if (!place.has(message.eventId)) place.set(message.eventId, i);
  });
  const created = new Map(data.messages.filter((m) => m.type === 'payment.created')
    .map((message) => [message.payment.paymentId, message.eventId]));
  const paidFirst = data.messages.filter((message) => message.type === 'payment.paid'
    && place.get(message.eventId) < place.get(created.get(message.payment.paymentId)));
  assert.ok(paidFirst.length > 10);
});

test('every request is signed over its exact bytes', async (t) => {
  const receiver = await startReceiver(t);
  await send(small, receiver);

  assert.ok(receiver.requests.length > 20);
  for (const { headers, bytes } of receiver.requests) {
    const hex = createHmac('sha256', SECRET).update(bytes).digest('hex');
    assert.equal(headers['x-signature'], `sha256=${hex}`);
    assert.equal(headers['content-type'], 'application/json');
  }
});

test('the run is started first, then orders, messages, bank lines and the check', async (t) => {
  const receiver = await startReceiver(t);
  // All the orders, to fill more than one batch, but only some messages, to be quick.
  await send({ ...data, messages: data.messages.slice(0, 50) }, receiver);

  assert.deepEqual(receiver.requests[0].json, data.run);
  const batches = receiver.sentTo('/feeds/orders').map((request) => request.json);
  assert.deepEqual(batches.map((batch) => batch.orders.length), [500, data.orders.length - 500]);
  assert.deepEqual(batches.flatMap((batch) => batch.orders), data.orders);
  assert.ok(batches.every((batch) => batch.runId === 'run_TestReceiver01'));
  const paths = receiver.requests.map((request) => request.path);
  assert.ok(paths.lastIndexOf('/feeds/orders') < paths.indexOf('/webhooks/payments'));

  const original = new Map(data.messages.map((message) => [message.eventId, message]));
  for (const { json } of receiver.sentTo('/webhooks/payments')) {
    assert.deepEqual(json, { ...original.get(json.eventId), runId: 'run_TestReceiver01' });
  }

  const lineBatches = receiver.sentTo('/feeds/bank-lines').map((request) => request.json);
  assert.deepEqual(lineBatches.flatMap((batch) => batch.lines), data.bankLines);
  assert.ok(lineBatches.every((batch) => batch.lines.length <= 500 && batch.runId === 'run_TestReceiver01'));
  assert.ok(paths.lastIndexOf('/webhooks/payments') < paths.indexOf('/feeds/bank-lines'));
  assert.equal(paths.at(-1), '/feeds/check');
  assert.deepEqual(receiver.requests.at(-1).json, { runId: 'run_TestReceiver01' });
});

test('no more messages are in flight than allowed', { timeout: 10_000 }, async (t) => {
  // Answers nothing until three messages are waiting, then gives a fourth one time to show up by mistake.
  const threeWaiting = Promise.withResolvers();
  let arrived = 0;
  const receiver = await startReceiver(t, async (request) => {
    if (request.path !== '/webhooks/payments') return null;
    arrived += 1;
    if (arrived === 3) setTimeout(threeWaiting.resolve, 50);
    await threeWaiting.promise;
    return null;
  });
  await send(small, receiver, { inFlight: 3 });

  assert.equal(receiver.inFlight.most, 3);
});

test('after a 5xx or a cut connection the same message is sent again until it is saved', async (t) => {
  const troubled = small.messages[0].eventId;
  const receiver = await startReceiver(t, ({ json }, tries) => {
    if (json.eventId !== troubled) return null;
    if (tries === 1) return { status: 503, body: { error: { code: 'DATABASE_DOWN', message: 'Later.' } } };
    return tries === 2 ? 'hang up' : null;
  });
  const result = await send(small, receiver, { delivery: { duplicateRate: 0 } });

  const tries = receiver.sentTo('/webhooks/payments').filter((request) => request.json.eventId === troubled);
  assert.equal(tries.length, 3);
  assert.ok(tries.every((request) => request.bytes.equals(tries[0].bytes)));
  assert.equal(result.sentAgain, 2);
  assert.deepEqual(result.failures, []);
});

test('it gives up after the maximum number of tries, waiting longer each time', async (t) => {
  const times = [];
  const receiver = await startReceiver(t, ({ json }) => {
    if (json.eventId !== small.messages[0].eventId) return null;
    times.push(performance.now());
    return { status: 500, body: {} };
  });
  // The waits are 500, 1000 and 2000 ms, times 0.1.
  const result = await send(small, receiver, { delivery: { duplicateRate: 0 }, maxTries: 4, timeScale: 0.1 });

  assert.equal(times.length, 4);
  // A timer may fire a moment early, so allow a few milliseconds.
  [50, 100, 200].forEach((wait, i) => assert.ok(times[i + 1] - times[i] >= wait - 5));
  assert.deepEqual(result.failures, [
    { eventId: small.messages[0].eventId, reason: 'no success after 4 tries (last: 500)' },
  ]);
  assert.equal(result.delivered, small.messages.length - 1);
});

test('after a 4xx the message is reported and not sent again, and the others still go', async (t) => {
  const refused = small.messages[0].eventId;
  const receiver = await startReceiver(t, ({ json }) => (json.eventId === refused
    ? { status: 400, body: { error: { code: 'INVALID_MESSAGE', message: 'no' } } }
    : null));
  const result = await send(small, receiver, { delivery: { duplicateRate: 0 } });

  assert.equal(eventIds(receiver.requests).filter((eventId) => eventId === refused).length, 1);
  assert.deepEqual(result.failures, [{ eventId: refused, reason: 'refused with 400 INVALID_MESSAGE' }]);
  assert.equal(result.delivered, small.messages.length - 1);
});

test('nothing else is sent when the server refuses the run', async (t) => {
  const receiver = await startReceiver(t, () => ({ status: 401, body: { error: { code: 'BAD_SIGNATURE' } } }));

  await assert.rejects(send(small, receiver), RefusedError);
  assert.equal(receiver.requests.length, 1);
});

test('delays, duplicates and shuffling follow their rates and the seed', () => {
  const plan = (options, seed = 42) => planDeliveries(data.messages, seed, options);
  const none = { duplicateRate: 0, delayRate: 0, shuffleRate: 0 };

  assert.deepEqual(plan(none).map((delivery) => delivery.message), data.messages);
  assert.deepEqual(plan(), plan());
  assert.notDeepEqual(plan(), plan({}, 43));
  assert.equal(plan({ ...none, duplicateRate: 1 }).length, data.messages.length * 2);
  const delayed = plan({ ...none, delayRate: 1, maxDelaySeconds: 2 });
  const place = new Map(data.messages.map((message, i) => [message, i]));
  assert.ok(delayed.every(({ message, dueMs }) => {
    const delay = dueMs - place.get(message) * 5;
    return delay >= 1 && delay <= 2000;
  }));
  assert.throws(() => plan({ delayRate: 1.5 }), /delayRate must be/);
});

test('the command sends a run, prints where to see it, and never prints the secret or a message', async (t) => {
  const receiver = await startReceiver(t);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'paisa-trail-sim-'));
  t.after(() => fs.rm(folder, { recursive: true }));

  const args = [CLI, 'send', '--payments', '30', '--time-scale', '0', '--url', `${receiver.url}/`, '--out', folder];
  const { stdout, stderr } = await promisify(execFile)(process.execPath, args, {
    env: { ...process.env, WEBHOOK_SECRET: SECRET },
  });

  assert.ok(stdout.includes(`Page: ${receiver.url}/runs/run_TestReceiver01\n`));
  assert.equal(stderr, '');
  assert.ok(!stdout.includes(SECRET) && !stdout.includes('bankReference'));
  const lines = JSON.parse(await fs.readFile(path.join(folder, 'bank-lines.json'), 'utf8'));
  assert.ok(lines.length > 0);
});
