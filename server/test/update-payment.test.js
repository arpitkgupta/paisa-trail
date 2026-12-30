import assert from 'node:assert/strict';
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
const created = paymentMessage({ eventId: 'evt_created', type: 'payment.created', occurredAt: at('09:00:00') });
const failed = paymentMessage({ eventId: 'evt_failed', type: 'payment.failed', occurredAt: at('09:01:00') });
const paid = paymentMessage({ eventId: 'evt_paid01', type: 'payment.paid', occurredAt: at('09:02:00') });
const refundAsked = paymentMessage({
  eventId: 'evt_refund1',
  type: 'refund.created',
  occurredAt: at('09:03:00'),
  refund: refund(),
});
const refundSent = paymentMessage({
  eventId: 'evt_refund2',
  type: 'refund.processed',
  occurredAt: at('09:04:00'),
  refund: refund({ bankReference: '111122223333' }),
});

const handleOne = (from = pool) => handleNextMessage(from, updatePayment);

async function payments() {
  const [rows] = await pool.query(
    `SELECT run_id, payment_id, order_id, amount_paise, method, bank_reference, status, started_at, updated_at
     FROM payments ORDER BY run_id, payment_id`,
  );
  return rows.map((row) => ({ ...row }));
}

async function refunds() {
  const [rows] = await pool.query('SELECT * FROM refunds ORDER BY run_id, refund_id');
  return rows.map((row) => ({ ...row }));
}

// Checks that every message was handled at the first try: a hidden deadlock or retry would show here.
async function assertAllDone() {
  const rows = await messageRows(pool);
  const others = rows.filter((row) => row.state !== 'done' || row.attempts !== 1);
  assert.deepEqual(others.map((row) => [row.event_id, row.state, row.attempts, row.last_error]), []);
}

// Makes a copy of a payment's messages under other ids, so many payments can be tested in one run.
function asPayment(messages, number) {
  const id = String(100000 + number);
  return messages.map((message) => ({
    ...message,
    eventId: `${message.eventId}x${id}`,
    payment: { ...message.payment, paymentId: `pay_${id}` },
    refund: message.refund && { ...message.refund, refundId: `rfd_${id}` },
  }));
}

for (const [name, messages] of [
  ['different times', [created, failed, paid, refundAsked, refundSent]],
  ['equal times', [created, failed, paid, refundAsked, refundSent].map((m) => ({ ...m, occurredAt: at('09:00:00') }))],
]) {
  test(`every arrival order of one payment's messages ends the same: ${name}`, async () => {
    const orders = allOrders(messages);
    assert.equal(orders.length, 120);
    const arrivals = orders.map((order, i) => asPayment(order, i));

    // One message of every payment arrives and is handled, then the next one, so each payment is rebuilt five times.
    for (let turn = 0; turn < messages.length; turn += 1) {
      await saveMessages(pool, arrivals.map((arrival) => arrival[turn]));
      while (await handleOne());
    }

    await assertAllDone();
    const [first, last] = name === 'equal times' ? ['09:00:00', '09:00:00'] : ['09:00:00', '09:04:00'];
    const paymentRows = await payments();
    const refundRows = await refunds();
    assert.equal(paymentRows.length, 120);
    assert.equal(refundRows.length, 120);
    paymentRows.forEach((row, i) => {
      assert.deepEqual(row, {
        run_id: RUN_ID,
        payment_id: `pay_${100000 + i}`,
        order_id: 'ord_7Kd02mQx',
        amount_paise: 49900,
        method: 'upi',
        bank_reference: '636312345678',
        status: 'paid',
        started_at: new Date(at(first)),
        updated_at: new Date(at(last)),
      });
    });
    for (const row of refundRows) {
      assert.equal(row.payment_id, row.refund_id.replace('rfd_', 'pay_'));
      assert.equal(row.status, 'processed');
      assert.equal(row.bank_reference, '111122223333');
    }
  });
}

test('a refund that arrives before its payment makes the payment, which is corrected later', async () => {
  await saveMessages(pool, [refundAsked]);
  await handleOne();
  assert.equal((await payments())[0].status, 'created');
  assert.equal((await refunds())[0].status, 'created');

  await saveMessages(pool, [failed]);
  await handleOne();
  assert.equal((await payments())[0].status, 'failed');
});

// Holds a worker just after it has read the payment's messages, before it does anything with them.
function pauseAfterReading(connection, reached, opened) {
  return {
    query: async (sql, values) => {
      const result = await connection.query(sql, values);
      if (/^SELECT body FROM messages/.test(sql)) {
        reached();
        await opened;
      }
      return result;
    },
  };
}

test('a slow worker can not put old state back over what a faster one saved', async (t) => {
  const slowPool = createPool(testDb);
  const fastPool = createPool(testDb);
  t.after(() => Promise.all([slowPool.end(), fastPool.end()]));
  await saveMessages(pool, [created]);
  await handleOne();

  // The slow worker has read the messages, among them no "paid" yet, and will write "failed".
  await saveMessages(pool, [failed]);
  const hasRead = gate();
  const goOn = gate();
  const slow = handleNextMessage(slowPool, (connection, message) =>
    updatePayment(pauseAfterReading(connection, hasRead.open, goOn.opened), message),
  );
  await hasRead.opened;

  // "paid" arrives and another worker takes it. It must wait for the slow one instead of overtaking it.
  await saveMessages(pool, [paid]);
  const fast = handleOne(fastPool);
  const overtook = await Promise.race([fast.then(() => true), sleep(300, false)]);
  goOn.open();
  await Promise.all([slow, fast]);

  assert.equal((await payments())[0].status, 'paid');
  assert.equal(overtook, false);
  await assertAllDone();
});

test('after waiting for the lock a worker sees messages that came since its transaction began', async (t) => {
  const [firstPool, secondPool] = [createPool(testDb), createPool(testDb)];
  t.after(() => Promise.all([firstPool.end(), secondPool.end()]));
  await saveMessages(pool, [created]);

  // This worker has already read something in its transaction. With MySQL's default level its picture of the
  // messages would be fixed from here on.
  const hasRead = gate();
  const goOn = gate();
  const waitingWorker = handleNextMessage(firstPool, async (connection, message) => {
    await connection.query('SELECT COUNT(*) FROM messages');
    hasRead.open();
    await goOn.opened;
    await updatePayment(connection, message);
  });
  await hasRead.opened;

  await saveMessages(pool, [paid]);
  await handleOne(secondPool);
  goOn.open();
  await waitingWorker;

  assert.equal((await payments())[0].status, 'paid');
  await assertAllDone();
});

test('two workers handling the first two messages of a new payment both succeed', async (t) => {
  const pools = [createPool(testDb), createPool(testDb)];
  t.after(() => Promise.all(pools.map((own) => own.end())));
  for (let i = 0; i < 50; i += 1) {
    await saveMessages(pool, asPayment([paid, refundAsked], i));
    await Promise.all(pools.map((own) => handleOne(own)));
  }
  await assertAllDone();
  const rows = await payments();
  assert.equal(rows.length, 50);
  assert.ok(rows.every((row) => row.status === 'paid' && row.updated_at.getTime() === Date.parse(at('09:03:00'))));
});

test('messages sent mixed up and repeated, while six workers run, end in the right state', async (t) => {
  const address = await startServer(t, { pool });
  // Every payment gets another set of messages, so the expected answers differ.
  const sets = [
    { messages: [created], status: 'created', refund: undefined },
    { messages: [created, failed], status: 'failed', refund: undefined },
    { messages: [created, failed, paid], status: 'paid', refund: undefined },
    { messages: [created, failed, refundAsked], status: 'failed', refund: 'created' },
    { messages: [created, paid, refundAsked, refundSent], status: 'paid', refund: 'processed' },
  ];
  const count = 60;
  const all = Array.from({ length: count }, (_, i) => asPayment(sets[i % sets.length].messages, i)).flat();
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

  assert.equal((await messageRows(pool)).length, all.length);
  await assertAllDone();
  const refundOf = new Map((await refunds()).map((row) => [row.payment_id, row.status]));
  const rows = await payments();
  assert.equal(rows.length, count);
  rows.forEach((row, i) => {
    assert.equal(row.status, sets[i % sets.length].status, row.payment_id);
    assert.equal(refundOf.get(row.payment_id), sets[i % sets.length].refund, row.payment_id);
  });
});

test('the same payment id in two runs is two payments', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await saveMessages(pool, [paid, { ...failed, runId: OTHER_RUN_ID }]);
  while (await handleOne());
  assert.deepEqual((await payments()).map((row) => [row.run_id, row.status]), [
    [RUN_ID, 'paid'],
    [OTHER_RUN_ID, 'failed'],
  ]);
});

test('a refund claimed by a second payment fails, and the first payment keeps it', async () => {
  const stranger = {
    ...refundSent,
    eventId: 'evt_stranger',
    payment: { ...refundSent.payment, paymentId: 'pay_stranger' },
  };
  await saveMessages(pool, [refundAsked, stranger]);
  while (await handleOne());

  const [first, second] = await messageRows(pool);
  assert.equal(first.state, 'done');
  assert.equal(second.last_error, 'REFUND_OF_ANOTHER_PAYMENT');
  assert.deepEqual((await refunds()).map((row) => [row.payment_id, row.status]), [['pay_9sXb3Rk1', 'created']]);
  assert.deepEqual((await payments()).map((row) => row.payment_id), ['pay_9sXb3Rk1']);
});

test('a saved message that can not be read fails with a code and changes nothing', async () => {
  await saveMessages(pool, [paid]);
  await pool.query('UPDATE messages SET body = ?', [Buffer.from('{"secret 636312345678')]);
  await handleOne();
  const [row] = await messageRows(pool);
  assert.equal(row.last_error, 'INVALID_JSON');
  assert.deepEqual(await payments(), []);
});
