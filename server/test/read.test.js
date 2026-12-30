import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createPool } from '../src/database.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, OTHER_RUN_ID, paymentMessage, RUN_ID } from './helpers/examples.js';
import { saveMessages } from './helpers/messages.js';
import { startServer } from './helpers/server.js';

let pool;
let address;

before(async () => {
  pool = await freshDatabase();
});
after(() => pool.end());

beforeEach(async (t) => {
  await pool.query('DELETE FROM runs');
  await addRun(pool);
  address = await startServer(t, { pool });
});

const START = '2026-12-28T09:00:00.000Z';

async function get(path) {
  const response = await fetch(address + path);
  return { status: response.status, body: await response.json(), headers: response.headers };
}

const listAddress = (query = {}, runId = RUN_ID) => `/api/runs/${runId}/payments?${new URLSearchParams(query)}`;

async function ids(query, runId) {
  const { status, body } = await get(listAddress(query, runId));
  assert.equal(status, 200, JSON.stringify(body));
  return body.payments.map((payment) => payment.paymentId);
}

async function addPayments(changes, runId = RUN_ID) {
  const rows = changes.map((change) => {
    const p = { orderId: 'ord_aaaaaa', amountPaise: 100, status: 'paid', startedAt: START, ...change };
    return [runId, p.id, p.orderId, p.amountPaise, 'upi', p.status, new Date(p.startedAt), new Date(START)];
  });
  await pool.query(
    'INSERT INTO payments (run_id, payment_id, order_id, amount_paise, method, status, started_at, updated_at) VALUES ?',
    [rows],
  );
}

async function addRefund(id, paymentId, status, createdAt, runId = RUN_ID) {
  await pool.query(
    `INSERT INTO refunds (run_id, refund_id, payment_id, amount_paise, status, created_at, updated_at)
     VALUES (?, ?, ?, 100, ?, ?, ?)`,
    [runId, id, paymentId, status, new Date(createdAt), new Date(createdAt)],
  );
}

async function addOrder(id, status, runId = RUN_ID) {
  await pool.query('INSERT INTO orders VALUES (?, ?, 100, ?, ?, ?)', [runId, id, status, new Date(START), new Date(START)]);
}

test('the summary of a run with nothing in it is all zeros, not missing fields', async () => {
  const { status, body, headers } = await get(`/api/runs/${RUN_ID}/summary`);

  assert.equal(status, 200);
  assert.equal(headers.get('Cache-Control'), 'no-store');
  assert.match(body.createdAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(Math.abs(Date.parse(body.createdAt) - Date.now()) < 60_000, 'the time is in UTC');
  const nothing = { count: 0, amountPaise: 0 };
  assert.deepEqual(body, {
    runId: RUN_ID,
    label: 'test run',
    asOf: '2026-12-30T00:00:00.000Z',
    createdAt: body.createdAt,
    messages: { waiting: 0, done: 0, parked: 0 },
    payments: { ...nothing, byStatus: { created: nothing, failed: nothing, paid: nothing } },
    matching: { state: 'not_run', finishedAt: null },
    moneyAtRiskPaise: null,
    problems: [],
  });
});

test('the summary adds up only its own run, in whole numbers', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await addPayments([
    { id: 'pay_aaaaaa', status: 'paid', amountPaise: 1_000_000_000 },
    { id: 'pay_bbbbbb', status: 'paid', amountPaise: 1_000_000_000 },
    { id: 'pay_cccccc', status: 'paid', amountPaise: 1_000_000_000 },
    { id: 'pay_dddddd', status: 'failed', amountPaise: 1 },
  ]);
  await addPayments([{ id: 'pay_aaaaaa', status: 'created', amountPaise: 777 }], OTHER_RUN_ID);
  const messages = ['evt_aaaaaa', 'evt_bbbbbb', 'evt_cccccc'].map((eventId) => paymentMessage({ eventId }));
  await saveMessages(pool, [...messages, paymentMessage({ runId: OTHER_RUN_ID })]);
  await pool.query("UPDATE messages SET state = 'parked' WHERE event_id = 'evt_aaaaaa'");

  const { body } = await get(`/api/runs/${RUN_ID}/summary`);

  assert.deepEqual(body.messages, { waiting: 2, done: 0, parked: 1 });
  assert.deepEqual(body.payments, {
    count: 4,
    amountPaise: 3_000_000_001,
    byStatus: {
      created: { count: 0, amountPaise: 0 },
      failed: { count: 1, amountPaise: 1 },
      paid: { count: 3, amountPaise: 3_000_000_000 },
    },
  });
});

test('a payment in the list has exactly the agreed fields', async () => {
  await addPayments([
    { id: 'pay_aaaaaa', orderId: 'ord_aaaaaa', status: 'failed', startedAt: '2026-12-28T09:14:02.120Z' },
    { id: 'pay_bbbbbb', orderId: 'ord_noOrder' },
  ]);
  await addOrder('ord_aaaaaa', 'pending');
  await addRefund('rfd_zzzzzz', 'pay_aaaaaa', 'failed', '2026-12-28T10:00:00Z');
  await addRefund('rfd_aaaaaa', 'pay_aaaaaa', 'created', '2026-12-28T11:00:00Z');
  await addRefund('rfd_bbbbbb', 'pay_aaaaaa', 'processed', '2026-12-28T11:00:00Z');

  const { body } = await get(listAddress());

  assert.deepEqual(body, {
    payments: [
      {
        paymentId: 'pay_aaaaaa',
        orderId: 'ord_aaaaaa',
        amountPaise: 100,
        method: 'upi',
        status: 'failed',
        orderStatus: 'pending',
        refundStatus: 'processed',
        problems: [],
        startedAt: '2026-12-28T09:14:02.120Z',
        updatedAt: START,
      },
      {
        paymentId: 'pay_bbbbbb',
        orderId: 'ord_noOrder',
        amountPaise: 100,
        method: 'upi',
        status: 'paid',
        orderStatus: null,
        refundStatus: null,
        problems: [],
        startedAt: START,
        updatedAt: START,
      },
    ],
    nextCursor: null,
  });
});

test('pages of any size show every payment once, in order, also when many started together', async () => {
  // 23 payments share three times. Only the last digit of the milliseconds differs. Ids mix capital and small letters.
  const letters = [...'aAbBcCdDeEfFgGhHiIjJkKl'];
  await addPayments(letters.map((letter, i) => ({ id: `pay_same0${letter}`, startedAt: `2026-12-28T09:00:00.00${i % 3}Z` })));
  const timeOf = (id) => letters.indexOf(id.at(-1)) % 3;
  const expected = letters
    .map((letter) => `pay_same0${letter}`)
    .sort((a, b) => timeOf(b) - timeOf(a) || (a < b ? 1 : -1));

  for (const limit of [1, 2, 5, 7, 22, 23, 24, 100]) {
    const seen = [];
    let cursor = '';
    let pages = 0;
    do {
      const { body } = await get(listAddress({ limit, cursor }));
      assert.ok(body.payments.length > 0 && body.payments.length <= limit);
      seen.push(...body.payments.map((payment) => payment.paymentId));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor !== null);
    assert.deepEqual(seen, expected, `limit ${limit}`);
    assert.equal(pages, Math.ceil(expected.length / limit), `limit ${limit}`);
  }
});

test('a payment that arrives between two pages does not repeat or hide another', async () => {
  await addPayments(['a', 'b', 'c', 'd'].map((letter) => ({ id: `pay_00000${letter}` })));
  const { body: first } = await get(listAddress({ limit: 2 }));
  await addPayments([{ id: 'pay_newest', startedAt: '2026-12-29T00:00:00Z' }]);
  assert.deepEqual(await ids({ limit: 2, cursor: first.nextCursor }), ['pay_00000b', 'pay_00000a']);
});

test('without a limit a page has 50 payments', async () => {
  await addPayments(Array.from({ length: 51 }, (_, i) => ({ id: `pay_${100000 + i}` })));
  const { body } = await get(listAddress());
  assert.equal(body.payments.length, 50);
  assert.notEqual(body.nextCursor, null);
});

test('filters work alone and together, and an empty one is ignored', async () => {
  await addPayments([
    { id: 'pay_aaaaaa', orderId: 'ord_shared', status: 'failed' },
    { id: 'pay_bbbbbb', orderId: 'ord_shared', status: 'paid' },
    { id: 'pay_cccccc', orderId: 'ord_single', status: 'paid' },
  ]);
  assert.deepEqual(await ids({ status: 'paid' }), ['pay_cccccc', 'pay_bbbbbb']);
  assert.deepEqual(await ids({ status: 'created' }), []);
  assert.deepEqual(await ids({ q: 'ord_shared' }), ['pay_bbbbbb', 'pay_aaaaaa']);
  assert.deepEqual(await ids({ q: 'pay_cccccc' }), ['pay_cccccc']);
  assert.deepEqual(await ids({ q: 'ord_shared', status: 'failed' }), ['pay_aaaaaa']);
  assert.deepEqual(await ids({ q: 'ord_shared', status: 'failed', limit: 1 }), ['pay_aaaaaa']);
  assert.deepEqual(await ids({ status: '', q: '', problem: '', limit: '', cursor: '' }), [
    'pay_cccccc',
    'pay_bbbbbb',
    'pay_aaaaaa',
  ]);
  assert.deepEqual(await ids({ problem: 'REFUND_LATE' }), []);
});

test('a search finds only a whole id, and strange text finds nothing', async () => {
  await addPayments([{ id: 'pay_aaaaaa' }]);
  for (const q of ['pay_aaa', 'PAY_AAAAAA', 'pay_aaaaa%', "' OR 1=1 -- ", '\\', '₹ भुगतान 😀', '\0', 'x'.repeat(2000)]) {
    assert.deepEqual(await ids({ q }), [], q);
  }
});

test('a wrong filter, limit or cursor gets 400 and is named', async () => {
  const cursorOf = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const cases = {
    status: ['refunded', 'PAID', "paid' OR '1'='1"],
    problem: ['LATE', 'refund_late'],
    limit: ['0', '101', '-1', '1.5', '1e1', ' 5', 'many', '99999999999999999999'],
    cursor: [
      'x',
      '%%%',
      '₹',
      cursorOf(null),
      cursorOf([]),
      cursorOf({}),
      cursorOf({ startedAt: 'yesterday', paymentId: 'pay_aaaaaa' }),
      cursorOf({ startedAt: START, paymentId: "' OR 1=1" }),
      cursorOf({ startedAt: START, paymentId: { a: 1 } }),
      cursorOf({ startedAt: START }),
    ],
  };
  for (const [name, values] of Object.entries(cases)) {
    for (const value of values) {
      const { status, body } = await get(listAddress({ [name]: value }));
      assert.equal(status, 400, `${name}=${value}`);
      assert.equal(body.error.code, 'INVALID_QUERY');
      assert.match(body.error.message, new RegExp(`^${name} `));
    }
    const twice = await get(`/api/runs/${RUN_ID}/payments?${name}=&${name}=`);
    assert.equal(twice.body.error?.code, 'INVALID_QUERY', `${name} given twice`);
  }
});

test('an unknown run and a badly written one both get 404', async () => {
  for (const id of [OTHER_RUN_ID, 'run_x', 'ord_7Kd02mQx', RUN_ID.toUpperCase(), `${RUN_ID}%20`, '%E0%A4%A', "'"]) {
    for (const page of ['summary', 'payments', 'problems']) {
      const { status, body } = await get(`/api/runs/${id}/${page}`);
      assert.equal(status, 404, id);
      assert.equal(body.error.code, 'RUN_NOT_FOUND', id);
    }
  }
});

test('one run never shows what belongs to another, even when their ids are the same', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await addPayments([{ id: 'pay_aaaaaa' }, { id: 'pay_bbbbbb' }]);
  await addPayments([{ id: 'pay_aaaaaa', amountPaise: 999 }, { id: 'pay_theirs' }], OTHER_RUN_ID);
  await addOrder('ord_aaaaaa', 'failed', OTHER_RUN_ID);
  await addRefund('rfd_aaaaaa', 'pay_aaaaaa', 'processed', START, OTHER_RUN_ID);

  const { body } = await get(listAddress({ limit: 1 }));
  const { body: next } = await get(listAddress({ cursor: body.nextCursor }));

  const [mine] = next.payments;
  assert.equal(body.payments[0].paymentId, 'pay_bbbbbb');
  assert.equal(next.payments.length, 1);
  assert.deepEqual([mine.amountPaise, mine.orderStatus, mine.refundStatus], [100, null, null]);
  // A cursor from one run only says where to go on. It can't open another run's rows.
  assert.deepEqual(await ids({ cursor: body.nextCursor }, OTHER_RUN_ID), ['pay_aaaaaa']);
  assert.deepEqual(await ids({ q: 'pay_theirs' }), []);
});

test('the pages say so when the database is down', async (t) => {
  t.mock.method(console, 'error', () => {});
  const deadPool = createPool({ ...testDb, port: 1 });
  t.after(() => deadPool.end());
  address = await startServer(t, { pool: deadPool });
  for (const page of ['summary', 'payments', 'problems']) {
    const { status, body } = await get(`/api/runs/${RUN_ID}/${page}`);
    assert.equal(status, 503);
    assert.equal(body.error.code, 'DATABASE_DOWN');
  }
});
