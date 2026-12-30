import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPool } from '../src/database.js';
import { updatePayment } from '../src/worker/update-payment.js';
import { handleNextMessage, startWorker } from '../src/worker/worker.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, OTHER_RUN_ID, paymentMessage, refund, RUN_ID } from './helpers/examples.js';
import { gate, messageRows, saveMessages, until } from './helpers/messages.js';
import { allOrders } from './helpers/orders.js';
import { send, startServer } from './helpers/server.js';

let pool;

before(async () => {
  pool = await freshDatabase();
});
after(() => pool.end());

beforeEach(async (t) => {
  await pool.query('DELETE FROM runs');
  await addRun(pool);
  t.mock.method(console, 'error', () => {});
});

const at = (time) => `2026-12-28T${time}Z`;
const withAmount = (amountPaise) => ({ ...paymentMessage().payment, amountPaise });

const created = paymentMessage({ eventId: 'evt_created', type: 'payment.created', occurredAt: at('09:00:00') });
const failed = paymentMessage({ eventId: 'evt_failed', type: 'payment.failed', occurredAt: at('09:01:00') });
const paid = paymentMessage({ eventId: 'evt_paid01', occurredAt: at('09:02:00') });
// The payment company corrects the amount, so the records have to be corrected too.
const paidAgain = paymentMessage({ eventId: 'evt_paid02', occurredAt: at('09:02:30'), payment: withAmount(50000) });
const refundMessage = (status, time, changes) =>
  paymentMessage({ eventId: `evt_refund${status}`, type: `refund.${status}`, occurredAt: at(time), refund: refund(changes) });
const refundCreated = refundMessage('created', '09:03:00');
const refundFailed = refundMessage('failed', '09:04:00');
const refundSent = refundMessage('processed', '09:05:00', { amountPaise: 20000 });

// Makes a copy of a payment's messages under other ids, so many payments can be tested in one run.
function asPayment(messages, number) {
  const id = String(100000 + number);
  return messages.map((message) => ({
    ...message,
    eventId: `${message.eventId}x${id}`,
    payment: { ...message.payment, paymentId: `pay_${id}` },
  }));
}

const handleOne = (from = pool) => handleNextMessage(from, updatePayment);
async function handleAll() {
  while (await handleOne());
}

async function movements() {
  const [rows] = await pool.query(
    `SELECT id, payment_id, refund_id, message_id, cause, created_at, account, amount_paise
     FROM movements LEFT JOIN entries ON entries.movement_id = movements.id ORDER BY id, account`,
  );
  return rows.map((row) => ({ ...row }));
}

// What the entries of each payment add up to: { pay_1: { customer: -100, payment_company: 100 } }
async function totals() {
  const result = {};
  for (const { payment_id: id, account, amount_paise: amount } of await movements()) {
    result[id] ??= {};
    result[id][account] = (result[id][account] ?? 0) + amount;
  }
  return result;
}

// Also checks that every message was handled at the first try: a hidden deadlock or retry would show here.
async function assertAllDone() {
  const others = (await messageRows(pool)).filter((row) => row.state !== 'done' || row.attempts !== 1);
  assert.deepEqual(others.map((row) => [row.event_id, row.state, row.attempts, row.last_error]), []);
}

test('each state puts the money where docs/api.md says', async () => {
  const cases = [
    { messages: [created], totals: undefined },
    { messages: [failed], totals: undefined },
    { messages: [paid], totals: { customer: -49900, payment_company: 49900 } },
    { messages: [failed, refundCreated], totals: { payment_company: -49900, on_the_way_back: 49900 } },
    { messages: [paid, refundCreated], totals: { customer: -49900, payment_company: 0, on_the_way_back: 49900 } },
    { messages: [paid, refundSent], totals: { customer: -29900, payment_company: 29900 } },
    { messages: [paid, refundFailed], totals: { customer: -49900, payment_company: 49900 } },
  ];
  await saveMessages(pool, cases.flatMap(({ messages }, i) => asPayment(messages, i)));
  await handleAll();

  await assertAllDone();
  const found = await totals();
  assert.deepEqual(cases.map((_, i) => found[`pay_${100000 + i}`]), cases.map((one) => one.totals));
});

test('a correction is a new movement, with its cause and message, and the old ones stay', async () => {
  for (const message of [paid, refundCreated, refundFailed, paidAgain]) {
    await saveMessages(pool, [message]);
    await handleOne();
  }
  const messageIds = (await messageRows(pool)).map((row) => row.id);
  const sides = (await movements()).map((row) => [row.message_id, row.cause, row.refund_id, row.account, row.amount_paise]);
  const refundId = refundCreated.refund.refundId;
  assert.deepEqual(sides, [
    [messageIds[0], 'payment.paid', '', 'customer', -49900],
    [messageIds[0], 'payment.paid', '', 'payment_company', 49900],
    [messageIds[1], 'refund.created', refundId, 'payment_company', -49900],
    [messageIds[1], 'refund.created', refundId, 'on_the_way_back', 49900],
    [messageIds[2], 'refund.failed', refundId, 'payment_company', 49900],
    [messageIds[2], 'refund.failed', refundId, 'on_the_way_back', -49900],
    [messageIds[3], 'payment.paid', '', 'customer', -100],
    [messageIds[3], 'payment.paid', '', 'payment_company', 100],
  ]);
});

test('every arrival order ends with the same totals, and only ever adds rows', async () => {
  const messages = [paid, paidAgain, refundCreated, refundFailed, refundSent];
  const arrivals = allOrders(messages).map(asPayment);
  assert.equal(arrivals.length, 120);

  let before = [];
  for (let turn = 0; turn < messages.length; turn += 1) {
    await saveMessages(pool, arrivals.map((arrival) => arrival[turn]));
    await handleAll();
    const now = await movements();
    assert.deepEqual(now.slice(0, before.length), before, 'an old row changed or is gone');
    before = now;
  }

  await assertAllDone();
  const found = Object.values(await totals());
  assert.equal(found.length, 120);
  for (const { on_the_way_back: onTheWay = 0, ...rest } of found) {
    assert.deepEqual({ ...rest, onTheWay }, { customer: -30000, payment_company: 30000, onTheWay: 0 });
  }
});

test('messages sent mixed up and repeated, while six workers run, are counted once', async (t) => {
  const address = await startServer(t, { pool });
  const all = Array.from({ length: 40 }, (_, i) => asPayment([created, failed, paid, refundCreated, refundSent], i)).flat();
  const deliveries = [...all, ...all].sort(() => Math.random() - 0.5);
  const workerPools = Array.from({ length: 6 }, () => createPool(testDb));
  t.after(() => Promise.all(workerPools.map((own) => own.end())));

  const stops = workerPools.map((own) => startWorker({ pool: own, handle: updatePayment, idleMs: 10 }));
  for (let i = 0; i < deliveries.length; i += 20) {
    await Promise.all(deliveries.slice(i, i + 20).map((m) => send(`${address}/webhooks/payments`, m)));
  }
  await until('every message to leave the queue', async () =>
    (await messageRows(pool)).every((row) => row.state !== 'waiting'),
  );
  await Promise.all(stops.map((stop) => stop()));

  await assertAllDone();
  const found = Object.values(await totals());
  assert.equal(found.length, 40);
  for (const { on_the_way_back: onTheWay = 0, ...rest } of found) {
    assert.deepEqual({ ...rest, onTheWay }, { customer: -29900, payment_company: 29900, onTheWay: 0 });
  }
});

test('two workers on two messages of one payment do not both add the same money', async (t) => {
  const [slowPool, fastPool] = [createPool(testDb), createPool(testDb)];
  t.after(() => Promise.all([slowPool.end(), fastPool.end()]));
  // Both messages are saved before either is handled, so both workers rebuild the payment as "paid".
  await saveMessages(pool, [created, paid]);

  // The slow worker has read the totals, which are still nothing, and hasn't added its movement yet.
  const hasRead = gate();
  const goOn = gate();
  const slow = handleNextMessage(slowPool, (connection, message) => {
    const query = async (sql, values) => {
      const result = await connection.query(sql, values);
      if (sql.startsWith('SELECT movements.refund_id')) {
        hasRead.open();
        await goOn.opened;
      }
      return result;
    };
    return updatePayment({ query }, message);
  });
  await hasRead.opened;
  const fast = handleOne(fastPool);
  const overtook = await Promise.race([fast.then(() => true), sleep(300, false)]);
  goOn.open();
  await Promise.all([slow, fast]);

  assert.equal(overtook, false);
  await assertAllDone();
  assert.deepEqual(await totals(), { [paid.payment.paymentId]: { customer: -49900, payment_company: 49900 } });
});

for (const [point, stopBefore] of [
  ['between the state change and the records', 'INSERT INTO movements'],
  ['between a movement and its two sides', 'INSERT INTO entries'],
  ['after the records, before the commit', undefined],
]) {
  test(`a worker killed ${point} leaves neither`, async (t) => {
    await saveMessages(pool, [paid]);
    const file = path.join(import.meta.dirname, 'helpers', 'worker-stuck-at.js');
    const worker = fork(file, stopBefore ? [stopBefore] : []);
    t.after(() => worker.kill('SIGKILL'));
    await once(worker, 'message');

    // This level also shows what isn't committed, so it proves that the state change really was written.
    const status = "SELECT status FROM payments WHERE status = 'paid'";
    const [uncommitted] = await readUncommitted(status);
    assert.equal(uncommitted.length, 1);
    worker.kill('SIGKILL');
    await once(worker, 'exit');
    await until('MySQL to undo the transaction', async () => (await readUncommitted(status))[0].length === 0);

    const [payments] = await pool.query('SELECT * FROM payments');
    assert.deepEqual([payments, await movements()], [[], []]);
    assert.equal((await messageRows(pool))[0].state, 'waiting');

    await handleOne();
    await assertAllDone();
    assert.deepEqual(await totals(), { [paid.payment.paymentId]: { customer: -49900, payment_company: 49900 } });
  });
}

// Runs the command itself, as a program of its own.
async function check(...args) {
  const child = fork(path.join(import.meta.dirname, '..', 'src', 'ledger', 'check.js'), args, {
    env: { ...process.env, DB_NAME: testDb.database },
    silent: true,
  });
  let output = '';
  child.stdout.on('data', (text) => (output += text));
  child.stderr.on('data', (text) => (output += text));
  const [exitCode] = await once(child, 'close');
  return { exitCode, lines: output.trim().split('\n') };
}

test('the check finds rows broken on purpose, in the right run, and prints only ids', async () => {
  await addRun(pool, OTHER_RUN_ID);
  const payments = Array.from({ length: 7 }, (_, i) => asPayment([paid, refundCreated], i));
  await saveMessages(pool, [...payments.flat(), { ...paid, runId: OTHER_RUN_ID }]);
  await handleAll();
  assert.deepEqual(await check(), { exitCode: 0, lines: ['Runs checked: 2. Mistakes found: 0.'] });

  const [rows] = await pool.query("SELECT id FROM movements WHERE run_id = ? AND refund_id = '' ORDER BY payment_id", [
    RUN_ID,
  ]);
  const ids = rows.map((row) => row.id);
  // Not zero, one side, no sides, wrong by the same amount on both sides, counted twice, a changed payment, and a
  // changed refund.
  await pool.query("UPDATE entries SET amount_paise = 1 WHERE movement_id = ? AND account = 'customer'", [ids[0]]);
  await pool.query("DELETE FROM entries WHERE movement_id = ? AND account = 'customer'", [ids[1]]);
  await pool.query('DELETE FROM entries WHERE movement_id = ?', [ids[2]]);
  await pool.query('UPDATE entries SET amount_paise = SIGN(amount_paise) * 777 WHERE movement_id = ?', [ids[3]]);
  const [{ insertId }] = await pool.query(
    `INSERT INTO movements (run_id, payment_id, message_id, cause)
     SELECT run_id, payment_id, 0, cause FROM movements WHERE id = ?`,
    [ids[4]],
  );
  await pool.query('INSERT INTO entries SELECT ?, account, amount_paise FROM entries WHERE movement_id = ?', [
    insertId,
    ids[4],
  ]);
  await pool.query("UPDATE payments SET status = 'failed' WHERE run_id = ? AND payment_id = 'pay_100005'", [RUN_ID]);
  await pool.query("UPDATE refunds SET status = 'processed' WHERE payment_id = 'pay_100006'");

  const { exitCode, lines } = await check('--run', RUN_ID);
  assert.equal(exitCode, 1);
  assert.deepEqual(lines, [
    ...ids.slice(0, 3).map((id) => `${RUN_ID}: movement ${id} is broken`),
    ...[0, 1, 2, 3, 4, 5].map((i) => `${RUN_ID}: wrong total for payment pay_10000${i}`),
    `${RUN_ID}: wrong total for refund rfd_Ha20cVn7 of payment pay_100006`,
    `${RUN_ID}: payment pay_100005 differs from its messages`,
    `${RUN_ID}: payment pay_100006 differs from its messages`,
    'Runs checked: 1. Mistakes found: 12.',
  ]);
  assert.equal((await check()).exitCode, 1);
  assert.equal((await check('--run', OTHER_RUN_ID)).exitCode, 0);
});

test('the check names a message that was given up, and a payment with more returned than was paid', async () => {
  const [bigRefund, bigRefundDone] = ['refund.created', 'refund.processed'].map((type, i) => ({
    ...refundCreated, type, eventId: `evt_BigRefund${i}`, refund: { ...refundCreated.refund, amountPaise: paid.payment.amountPaise + 1 },
  }));
  const givenUp = { ...paid, eventId: 'evt_GivenUp1', payment: { ...paid.payment, paymentId: 'pay_GivenUp1' } };
  await saveMessages(pool, [paid, bigRefund, bigRefundDone]);
  await handleAll();
  await saveMessages(pool, [givenUp]);
  await pool.query("UPDATE messages SET state = 'parked' WHERE event_id = 'evt_GivenUp1'");
  assert.deepEqual((await check()).lines, [
    `${RUN_ID}: message evt_GivenUp1 was given up`,
    `${RUN_ID}: payment pay_GivenUp1 differs from its messages`,
    `${RUN_ID}: payment ${paid.payment.paymentId} has more returned than was paid`,
    'Runs checked: 1. Mistakes found: 3.',
  ]);
});

test('the check does not call a run it can not find correct', async () => {
  assert.deepEqual(await check('--run', 'run_nothere'), { exitCode: 1, lines: ['No run has this id.'] });
});

async function readUncommitted(sql) {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED');
    return await connection.query(sql);
  } finally {
    connection.release();
  }
}
