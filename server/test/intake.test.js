import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import zlib from 'node:zlib';
import { createPool } from '../src/database.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, order, OTHER_RUN_ID, paymentMessage, refund, RUN_ID } from './helpers/examples.js';
import { send, sign, startServer } from './helpers/server.js';

const KB = 1024;
let pool;
let address;
let messagesUrl;
let ordersUrl;
let runsUrl;

before(async () => {
  pool = await freshDatabase();
});
after(() => pool.end());

beforeEach(async (t) => {
  await pool.query('DELETE FROM runs');
  await addRun(pool);
  address = await startServer(t, { pool });
  messagesUrl = `${address}/webhooks/payments`;
  ordersUrl = `${address}/feeds/orders`;
  runsUrl = `${address}/feeds/runs`;
});

async function savedMessages() {
  const [rows] = await pool.query('SELECT * FROM messages ORDER BY id');
  return rows;
}

function assertRefused(answer, status, code, message = /./) {
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  assert.deepEqual(Object.keys(answer.body), ['error']);
  assert.deepEqual(Object.keys(answer.body.error), ['code', 'message']);
  assert.equal(answer.body.error.code, code);
  assert.match(answer.body.error.message, message);
}

// Adds spaces after the JSON until the body has exactly this many bytes.
const padded = (content, bytes) => JSON.stringify(content).padEnd(bytes, ' ');

test('a signed message is saved with exactly the bytes that came', async () => {
  // Odd spacing, an unknown field and Hindi text: none of it may be tidied up.
  const body = `{ "note":"भुगतान ₹499 ✓",  ${JSON.stringify(paymentMessage()).slice(1)}\n`;

  const answer = await send(messagesUrl, body);

  assert.deepEqual(answer, { status: 200, body: { received: true, duplicate: false } });
  const [saved] = await savedMessages();
  assert.deepEqual(saved.body, Buffer.from(body));
  assert.equal(saved.run_id, RUN_ID);
  assert.equal(saved.event_id, 'evt_Qm81LzT4');
  assert.equal(saved.payment_id, 'pay_9sXb3Rk1');
  assert.equal(saved.state, 'waiting');
  assert.equal(saved.attempts, 0);
});

test('a missing, wrong or badly written signature is refused, and nothing is saved', async () => {
  const body = JSON.stringify(paymentMessage());
  const good = sign(body);
  const signatures = {
    'empty': '',
    'no prefix': good.slice('sha256='.length),
    'capital letters': `sha256=${good.slice(7).toUpperCase()}`,
    'too short': good.slice(0, -1),
    'too long': `${good}0`,
    'not hexadecimal': `sha256=${'z'.repeat(64)}`,
    'another secret': sign(body, 'some-other-secret-that-is-long-enough'),
    'all zeros': `sha256=${'0'.repeat(64)}`,
  };
  for (const [name, signature] of Object.entries(signatures)) {
    const answer = await send(messagesUrl, body, { signature });
    assert.equal(answer.status, 401, name);
    assertRefused(answer, 401, 'BAD_SIGNATURE');
  }

  const unsigned = await fetch(messagesUrl, { method: 'POST', body });
  assert.equal(unsigned.status, 401);
  assert.deepEqual(await savedMessages(), []);
});

test('changing the body after signing is refused, even by one space', async () => {
  const body = JSON.stringify(paymentMessage());
  const signature = sign(body);

  for (const changed of [body.replace('49900', '49901'), `${body} `, body.replace(':', ': ')]) {
    assertRefused(await send(messagesUrl, changed, { signature }), 401, 'BAD_SIGNATURE');
  }
  assert.deepEqual(await savedMessages(), []);
});

test('the checks run in the agreed order: size, signature, JSON, fields, run', async () => {
  const wrong = { signature: `sha256=${'0'.repeat(64)}` };
  assertRefused(await send(messagesUrl, 'x'.repeat(17 * KB), wrong), 413, 'BODY_TOO_LARGE');
  assertRefused(await send(messagesUrl, 'not json', wrong), 401, 'BAD_SIGNATURE');
  assertRefused(await send(messagesUrl, 'not json'), 400, 'INVALID_JSON');
  const unknownRun = { runId: OTHER_RUN_ID };
  assertRefused(await send(messagesUrl, paymentMessage({ ...unknownRun, type: 'paid' })), 400, 'INVALID_MESSAGE');
  assertRefused(await send(messagesUrl, paymentMessage(unknownRun)), 404, 'RUN_NOT_FOUND');
});

test('a body at the size limit is accepted, and one byte more is refused', async () => {
  const run = { label: 'big', asOf: '2026-12-30T00:00:00Z' };
  const orders = { runId: RUN_ID, orders: [order()] };
  assert.equal((await send(messagesUrl, padded(paymentMessage(), 16 * KB))).status, 200);
  assertRefused(await send(messagesUrl, padded(paymentMessage(), 16 * KB + 1)), 413, 'BODY_TOO_LARGE');
  assert.equal((await send(runsUrl, padded(run, 16 * KB))).status, 201);
  assertRefused(await send(runsUrl, padded(run, 16 * KB + 1)), 413, 'BODY_TOO_LARGE');
  assert.equal((await send(ordersUrl, padded(orders, KB * KB))).status, 200);
  assertRefused(await send(ordersUrl, padded(orders, KB * KB + 1)), 413, 'BODY_TOO_LARGE');
});

test('a body that is not JSON text is refused', async () => {
  const notUtf8 = Buffer.concat([Buffer.from('{"label":"'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')]);
  for (const body of ['', '{', '{"a":1,}', notUtf8]) {
    assertRefused(await send(messagesUrl, body), 400, 'INVALID_JSON');
  }
  const zipped = zlib.gzipSync(JSON.stringify(paymentMessage()));
  assertRefused(await send(messagesUrl, zipped, { headers: { 'Content-Encoding': 'gzip' } }), 400, 'INVALID_JSON');
});

test('a wrong field in a message is refused and named, without repeating its value', async () => {
  const payment = (changes) => paymentMessage({ payment: { ...paymentMessage().payment, ...changes } });
  const refundOf = (changes) => paymentMessage({ type: 'refund.created', refund: refund(changes) });
  const cases = [
    [null, 'The body'],
    [[], 'The body'],
    ['"text"', 'The body'],
    [paymentMessage({ eventId: undefined }), 'eventId'],
    [paymentMessage({ eventId: 'evt_short' }), 'eventId'],
    [paymentMessage({ eventId: `evt_${'a'.repeat(33)}` }), 'eventId'],
    [paymentMessage({ eventId: 'evt_Qm81LzT4\n' }), 'eventId'],
    [paymentMessage({ eventId: 12345678 }), 'eventId'],
    [paymentMessage({ runId: 'ord_7Kd02mQx' }), 'runId'],
    [paymentMessage({ type: 'payment.settled' }), 'type'],
    [paymentMessage({ occurredAt: '2026-12-28 09:14:31' }), 'occurredAt'],
    [paymentMessage({ occurredAt: '2026-12-28T09:14:31+05:30' }), 'occurredAt'],
    [paymentMessage({ occurredAt: '2026-02-30T09:14:31Z' }), 'occurredAt'],
    [paymentMessage({ occurredAt: '0000-01-01T00:00:00Z' }), 'occurredAt'],
    [paymentMessage({ occurredAt: 1798449271000 }), 'occurredAt'],
    [paymentMessage({ payment: null }), 'payment'],
    [payment({ paymentId: null }), 'payment.paymentId'],
    [payment({ orderId: 'ord_7Kd02m₹x' }), 'payment.orderId'],
    [payment({ amountPaise: 0 }), 'payment.amountPaise'],
    [payment({ amountPaise: -49900 }), 'payment.amountPaise'],
    [payment({ amountPaise: 499.5 }), 'payment.amountPaise'],
    [payment({ amountPaise: '49900' }), 'payment.amountPaise'],
    [payment({ amountPaise: 1_000_000_001 }), 'payment.amountPaise'],
    [payment({ method: 'cash' }), 'payment.method'],
    [payment({ bankReference: undefined }), 'payment.bankReference'],
    [payment({ bankReference: 636312345678 }), 'payment.bankReference'],
    [payment({ bankReference: '63631234567' }), 'payment.bankReference'],
    [paymentMessage({ refund: undefined }), 'refund'],
    [paymentMessage({ refund: refund() }), 'refund'],
    [paymentMessage({ type: 'refund.created' }), 'refund'],
    [refundOf({ refundId: 'pay_9sXb3Rk1' }), 'refund.refundId'],
    [refundOf({ amountPaise: null }), 'refund.amountPaise'],
    [refundOf({ bankReference: undefined }), 'refund.bankReference'],
  ];
  for (const [body, field] of cases) {
    const answer = await send(messagesUrl, body);
    assertRefused(answer, 400, 'INVALID_MESSAGE', new RegExp(`^${field} must `));
    assert.doesNotMatch(answer.body.error.message, /499|6363|evt_Q|cash|settled/);
  }
  assert.deepEqual(await savedMessages(), []);
});

test('the largest amount, a null reference, a refund and a time without milliseconds are accepted', async () => {
  const message = paymentMessage({
    type: 'refund.created',
    occurredAt: '2028-02-29T23:59:59Z',
    payment: { ...paymentMessage().payment, amountPaise: 1_000_000_000, bankReference: null },
    refund: refund(),
  });
  assert.equal((await send(messagesUrl, message)).status, 200);
});

test('20 copies of one message sent at the same moment are saved once', async () => {
  const copies = Array.from({ length: 20 }, () => send(messagesUrl, paymentMessage()));

  const answers = await Promise.all(copies);

  assert.ok(answers.every((answer) => answer.status === 200 && answer.body.received));
  assert.equal(answers.filter((answer) => answer.body.duplicate === false).length, 1);
  assert.equal((await savedMessages()).length, 1);
});

test('the first copy is kept when a repeat says something else', async () => {
  const first = paymentMessage();
  await send(messagesUrl, first);

  const answer = await send(messagesUrl, paymentMessage({ type: 'payment.failed' }));

  assert.deepEqual(answer, { status: 200, body: { received: true, duplicate: true } });
  const [saved] = await savedMessages();
  assert.deepEqual(JSON.parse(saved.body), first);
});

test('the same event id is a new message in another run, and when only its capitals differ', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await send(messagesUrl, paymentMessage());
  for (const changes of [{ runId: OTHER_RUN_ID }, { eventId: 'evt_qM81lZt4' }]) {
    const answer = await send(messagesUrl, paymentMessage(changes));
    assert.equal(answer.body.duplicate, false);
  }
  assert.equal((await savedMessages()).length, 3);
});

test('a clash on any other unique key is an error, not a repeat', async (t) => {
  t.mock.method(console, 'error', () => {});
  await send(messagesUrl, paymentMessage());
  await pool.query('ALTER TABLE messages ADD UNIQUE KEY one_per_payment (payment_id)');
  try {
    assertRefused(await send(messagesUrl, paymentMessage({ eventId: 'evt_another1' })), 500, 'SERVER_ERROR');
  } finally {
    await pool.query('ALTER TABLE messages DROP KEY one_per_payment');
  }
});

test('starting a run gives a new id that can not be guessed, and saves the label and the clock', async () => {
  const label = '✓'.repeat(99) + '😀';
  const first = await send(runsUrl, { label, asOf: '2026-12-30T00:00:00.123Z' });
  const second = await send(runsUrl, { label, asOf: '2026-12-30T00:00:00.123Z' });

  assert.equal(first.status, 201);
  assert.match(first.body.runId, /^run_[0-9a-f]{32}$/);
  assert.notEqual(first.body.runId, second.body.runId);
  const [[run]] = await pool.query('SELECT * FROM runs WHERE id = ?', [first.body.runId]);
  assert.equal(run.label, label);
  assert.equal(run.as_of.toISOString(), '2026-12-30T00:00:00.123Z');
});

test('a run with a wrong label or clock is refused', async () => {
  const asOf = '2026-12-30T00:00:00.000Z';
  for (const label of [undefined, null, '', 42, 'x'.repeat(101)]) {
    assertRefused(await send(runsUrl, { label, asOf }), 400, 'INVALID_MESSAGE', /^label must /);
  }
  assertRefused(await send(runsUrl, { label: 'seed 42' }), 400, 'INVALID_MESSAGE', /^asOf must /);
  assertRefused(await send(runsUrl, { label: 'x', asOf }, { signature: 'no' }), 401, 'BAD_SIGNATURE');
});

test('a run says how many days a refund may take, from 1 to 30, and normally 5', async () => {
  const asOf = '2026-12-30T00:00:00.000Z';
  const savedDays = async (body) => {
    const answer = await send(runsUrl, { label: 'x', asOf, ...body });
    assert.equal(answer.status, 201, JSON.stringify(answer.body));
    const [[run]] = await pool.query('SELECT refund_due_days AS days FROM runs WHERE id = ?', [answer.body.runId]);
    return run.days;
  };
  assert.equal(await savedDays({}), 5);
  assert.equal(await savedDays({ refundDueDays: 1 }), 1);
  assert.equal(await savedDays({ refundDueDays: 30 }), 30);
  for (const refundDueDays of [0, 31, 2.5, '5', null]) {
    assertRefused(await send(runsUrl, { label: 'x', asOf, refundDueDays }), 400, 'INVALID_MESSAGE', /^refundDueDays must /);
  }
});

async function savedOrders() {
  const [rows] = await pool.query('SELECT * FROM orders ORDER BY order_id');
  return rows.map((row) => [row.order_id, row.amount_paise, row.status, row.updated_at.toISOString()]);
}

test('for an order sent again, the later update is kept whatever the order of arrival', async () => {
  const early = order({ status: 'pending', amountPaise: 100, updatedAt: '2026-12-28T09:00:00Z' });
  const late = order({ status: 'paid', amountPaise: 200, updatedAt: '2026-12-28T10:00:00Z' });
  const sameTime = order({ status: 'failed', amountPaise: 300, updatedAt: '2026-12-28T10:00:00Z' });
  const expected = [['ord_7Kd02mQx', 200, 'paid', '2026-12-28T10:00:00.000Z']];

  for (const batches of [[[early], [late], [sameTime]], [[late], [early], [sameTime]], [[early, late, sameTime]]]) {
    await pool.query('DELETE FROM orders');
    for (const orders of batches) {
      const answer = await send(ordersUrl, { runId: RUN_ID, orders });
      assert.deepEqual(answer, { status: 200, body: { received: orders.length } });
    }
    assert.deepEqual(await savedOrders(), expected);
  }
});

test('batches with the same orders, sent at the same moment in opposite directions, are all saved', async () => {
  const batch = (minute) =>
    Array.from({ length: 200 }, (_, i) =>
      order({ orderId: `ord_${100000 + i}`, amountPaise: minute, updatedAt: `2026-12-28T09:${minute}:00Z` }),
    );
  const batches = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? batch(10 + i) : batch(10 + i).reverse()));

  const answers = await Promise.all(batches.map((orders) => send(ordersUrl, { runId: RUN_ID, orders })));

  assert.ok(answers.every((answer) => answer.status === 200), 'no batch met a deadlock');
  assert.ok((await savedOrders()).every(([, amountPaise]) => amountPaise === 39));
});

test('a batch with one wrong order saves none of them and says which one', async () => {
  const orders = [order({ orderId: 'ord_aaaaaa' }), order({ orderId: 'ord_bbbbbb', status: 'lost' })];
  const answer = await send(ordersUrl, { runId: RUN_ID, orders });
  assertRefused(answer, 400, 'INVALID_MESSAGE', /^orders\[1\]\.status must /);
  assert.deepEqual(await savedOrders(), []);
});

test('a batch holds 1 to 500 orders of a run that exists', async () => {
  const many = (count) => Array.from({ length: count }, (_, i) => order({ orderId: `ord_${100000 + i}` }));
  assert.deepEqual((await send(ordersUrl, { runId: RUN_ID, orders: many(500) })).body, { received: 500 });
  for (const orders of [undefined, {}, [], many(501)]) {
    assertRefused(await send(ordersUrl, { runId: RUN_ID, orders }), 400, 'INVALID_MESSAGE', /^orders must /);
  }
  assertRefused(await send(ordersUrl, { runId: OTHER_RUN_ID, orders: many(1) }), 404, 'RUN_NOT_FOUND');
});

test('a database that is down gives 503, so the sender tries again', async (t) => {
  const deadPool = createPool({ ...testDb, port: 1 });
  t.after(() => deadPool.end());
  const deadAddress = await startServer(t, { pool: deadPool });
  assertRefused(await send(`${deadAddress}/webhooks/payments`, paymentMessage()), 503, 'DATABASE_DOWN');
});

test('an unexpected error gives 500, and neither the answer nor the log shows the message', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  await pool.query('RENAME TABLE messages TO messages_away');
  try {
    const answer = await send(messagesUrl, paymentMessage());
    assertRefused(answer, 500, 'SERVER_ERROR');
    assert.doesNotMatch(answer.body.error.message, /messages|table/i);
  } finally {
    await pool.query('RENAME TABLE messages_away TO messages');
  }
  const logged = log.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  assert.match(logged, /ER_NO_SUCH_TABLE/);
  assert.match(logged, /saveMessage/);
  assert.doesNotMatch(logged, /636312345678|49900|evt_/);
});
