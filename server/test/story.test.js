import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { updatePayment } from '../src/worker/update-payment.js';
import { handleNextMessage } from '../src/worker/worker.js';
import { freshDatabase } from './helpers/database.js';
import { addRun, OTHER_RUN_ID, paymentMessage, refund, RUN_ID } from './helpers/examples.js';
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

const PAYMENT_ID = 'pay_9sXb3Rk1';
const ORDER_ID = 'ord_7Kd02mQx';
const REFUND_ID = 'rfd_Ha20cVn7';
const at = (time) => `2026-12-28T${time}.000Z`;

async function get(paymentId = PAYMENT_ID, runId = RUN_ID, from = address) {
  const response = await fetch(`${from}/api/runs/${runId}/payments/${paymentId}`);
  return { status: response.status, body: await response.json() };
}

let eventNumber = 100000;
const message = (type, time, changes = {}) =>
  paymentMessage({ eventId: `evt_${(eventNumber += 1)}`, type, occurredAt: at(time), ...changes });
const refundMessage = (type, time, changes) => message(type, time, { refund: refund(changes) });
const asPayment = (paymentId, orderId = ORDER_ID) => ({ payment: { ...paymentMessage().payment, paymentId, orderId } });

// Saves messages and has the real worker handle them.
async function handle(...messages) {
  await saveMessages(pool, messages);
  while (await handleNextMessage(pool, updatePayment));
}

async function addOrder(status, createdAt, updatedAt, runId = RUN_ID) {
  await pool.query('INSERT INTO orders VALUES (?, ?, 49900, ?, ?, ?)', [
    runId,
    ORDER_ID,
    status,
    new Date(createdAt),
    new Date(updatedAt),
  ]);
}

// The bank lines, matches and problems are put in directly, the way the check saves them.
async function addLine(lineId, direction, postedAt, { runId = RUN_ID, amountPaise = 49900, match } = {}) {
  await pool.query('INSERT INTO bank_lines VALUES (?, ?, ?, ?, NULL, ?)', [
    runId,
    lineId,
    direction,
    amountPaise,
    new Date(postedAt),
  ]);
  if (match) {
    const { paymentId = PAYMENT_ID, refundId = null, by = 'reference' } = match;
    await pool.query('INSERT INTO line_matches VALUES (?, ?, ?, ?, ?)', [runId, lineId, paymentId, refundId, by]);
  }
}

async function addProblem(number, code, records, { runId = RUN_ID, amountPaise = 49900 } = {}) {
  await pool.query('INSERT INTO problems VALUES (?, ?, ?, ?, ?)', [runId, number, code, amountPaise, `Reason ${number}.`]);
  await pool.query('INSERT INTO problem_records VALUES ?', [records.map(([kind, id]) => [runId, number, kind, id])]);
}

const setMatching = (state) => pool.query('UPDATE runs SET matching_state = ? WHERE id = ?', [state, RUN_ID]);

const typesOf = (body) => body.events.map((event) => (event.missing ? `missing ${event.type}` : event.type));
const gapsOf = (body) => body.events.filter((event) => event.missing);

test('a payment that was debited but failed: the whole story in one answer', async () => {
  await addOrder('failed', at('09:14:02'), at('09:19:02'));
  await handle(
    message('payment.created', '09:14:05'),
    message('payment.failed', '09:15:00'),
    refundMessage('refund.created', '10:00:00'),
    message('payment.created', '09:30:00', asPayment('pay_zzzzzz')),
    message('payment.created', '09:20:00', asPayment('pay_otherTry')),
    message('payment.created', '09:20:00', asPayment('pay_otherOrder', 'ord_another')),
  );
  await addLine('line_debit1', 'debit', at('09:14:30'), { match: { by: 'amount_and_time' } });
  await addLine('line_nobody', 'debit', at('09:14:31'));
  await addProblem(1, 'DEBITED_NOT_CONFIRMED', [
    ['order', ORDER_ID],
    ['payment', PAYMENT_ID],
    ['refund', REFUND_ID],
    ['line', 'line_debit1'],
  ]);
  await addProblem(2, 'CONFIRMED_NOT_SETTLED', [['payment', 'pay_otherTry']]);
  await setMatching('done');

  const { status, body } = await get();

  assert.equal(status, 200);
  assert.match(body.movements[0].at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const event = { refundId: null, lineId: null, matchedBy: null, missing: false, amountPaise: 49900 };
  assert.deepEqual(body, {
    runId: RUN_ID,
    asOf: '2026-12-30T00:00:00.000Z',
    matchingState: 'done',
    payment: {
      paymentId: PAYMENT_ID,
      orderId: ORDER_ID,
      amountPaise: 49900,
      method: 'upi',
      status: 'failed',
      orderStatus: 'failed',
      refundStatus: 'created',
      problems: ['DEBITED_NOT_CONFIRMED'],
      startedAt: at('09:14:05'),
      updatedAt: at('10:00:00'),
      bankReference: '636312345678',
    },
    problems: [
      {
        code: 'DEBITED_NOT_CONFIRMED',
        amountPaise: 49900,
        reason: 'Reason 1.',
        orderIds: [ORDER_ID],
        paymentIds: [PAYMENT_ID],
        refundIds: [REFUND_ID],
        lines: [
          { lineId: 'line_debit1', direction: 'debit', amountPaise: 49900, bankReference: null, postedAt: at('09:14:30') },
        ],
      },
    ],
    refunds: [
      {
        refundId: REFUND_ID,
        amountPaise: 49900,
        status: 'created',
        bankReference: null,
        createdAt: at('10:00:00'),
        updatedAt: at('10:00:00'),
        dueAt: '2027-01-02T10:00:00.000Z',
        arrivedAt: null,
      },
    ],
    otherPaymentIds: ['pay_otherTry', 'pay_zzzzzz'],
    events: [
      { ...event, at: at('09:14:02'), source: 'shop', type: 'order.created' },
      { ...event, at: at('09:14:05'), source: 'payment_company', type: 'payment.created' },
      {
        ...event,
        at: at('09:14:30'),
        source: 'bank',
        type: 'bank.debit',
        lineId: 'line_debit1',
        matchedBy: 'amount_and_time',
      },
      { ...event, at: at('09:14:30'), source: 'shop', type: 'order.paid', missing: true },
      { ...event, at: at('09:15:00'), source: 'payment_company', type: 'payment.failed' },
      { ...event, at: at('09:19:02'), source: 'shop', type: 'order.failed' },
      { ...event, at: at('10:00:00'), source: 'payment_company', type: 'refund.created', refundId: REFUND_ID },
    ],
    movements: [
      {
        at: body.movements[0].at,
        cause: 'refund.created',
        refundId: REFUND_ID,
        entries: [
          { account: 'payment_company', amountPaise: -49900 },
          { account: 'on_the_way_back', amountPaise: 49900 },
        ],
      },
    ],
  });
});

test('a late refund and a missing debit each show what should have happened', async () => {
  await handle(
    message('payment.paid', '09:00:00'),
    message('payment.paid', '09:05:00', { payment: { ...paymentMessage().payment, amountPaise: 50000 } }),
    refundMessage('refund.created', '10:00:00', { amountPaise: 700 }),
    refundMessage('refund.created', '11:00:00', { refundId: 'rfd_second', amountPaise: 800 }),
    refundMessage('refund.processed', '11:30:00', { refundId: 'rfd_second', amountPaise: 800 }),
  );
  await pool.query('UPDATE runs SET refund_due_days = 1');
  await addLine('line_credit', 'credit', at('12:00:00'), { amountPaise: 800, match: { refundId: 'rfd_second' } });
  await addLine('line_credi2', 'credit', at('13:00:00'), { amountPaise: 1, match: { refundId: 'rfd_second' } });
  await addProblem(1, 'CONFIRMED_NOT_SETTLED', [['payment', PAYMENT_ID]]);
  await addProblem(2, 'AMOUNT_MISMATCH', [['payment', PAYMENT_ID]]);
  await addProblem(3, 'REFUND_LATE', [['payment', PAYMENT_ID], ['refund', REFUND_ID]]);
  await setMatching('done');

  const { body } = await get();

  assert.deepEqual(body.payment.problems, ['CONFIRMED_NOT_SETTLED', 'AMOUNT_MISMATCH', 'REFUND_LATE']);
  assert.deepEqual([body.payment.orderStatus, body.payment.refundStatus], [null, 'processed']);
  const event = { lineId: null, matchedBy: null, missing: true, source: 'bank' };
  assert.deepEqual(gapsOf(body), [
    { ...event, at: at('09:05:00'), type: 'bank.debit', amountPaise: 50000, refundId: null },
    { ...event, at: '2026-12-29T10:00:00.000Z', type: 'bank.credit', amountPaise: 700, refundId: REFUND_ID },
  ]);
  assert.deepEqual(body.refunds.map(({ refundId, dueAt, arrivedAt }) => [refundId, dueAt, arrivedAt]), [
    [REFUND_ID, '2026-12-29T10:00:00.000Z', null],
    ['rfd_second', '2026-12-29T11:00:00.000Z', at('12:00:00')],
  ]);
  const credit = body.events.find((one) => one.lineId === 'line_credit');
  assert.deepEqual([credit.type, credit.refundId, credit.matchedBy], ['bank.credit', 'rfd_second', 'reference']);
});

test('events at the same moment keep the agreed order, and a waiting message is shown too', async () => {
  await addOrder('paid', at('09:00:00'), at('09:00:00'));
  await handle(
    refundMessage('refund.processed', '09:00:00'),
    refundMessage('refund.created', '09:00:00'),
    message('payment.paid', '09:00:00'),
  );
  await saveMessages(pool, [message('payment.created', '09:00:00')]);
  await addLine('line_credit', 'credit', at('09:00:00'), { match: { refundId: REFUND_ID } });
  await addLine('line_debitB', 'debit', at('09:00:00'), { match: {} });
  await addLine('line_debitA', 'debit', at('09:00:00'), { match: {} });
  await setMatching('done');

  const { body } = await get();

  assert.deepEqual(typesOf(body), [
    'order.created',
    'payment.created',
    'payment.paid',
    'refund.created',
    'refund.processed',
    'bank.debit',
    'bank.debit',
    'bank.credit',
    'order.paid',
  ]);
  const lineIds = body.events.map((event) => event.lineId).filter(Boolean);
  assert.deepEqual(lineIds, ['line_debitA', 'line_debitB', 'line_credit']);
});

test("until the check is done, an earlier check's result isn't shown", async () => {
  await handle(message('payment.paid', '09:00:00'), refundMessage('refund.created', '10:00:00'));
  await addLine('line_credit', 'credit', at('12:00:00'), { match: { refundId: REFUND_ID } });
  await addProblem(1, 'CONFIRMED_NOT_SETTLED', [['payment', PAYMENT_ID]]);

  for (const state of ['not_run', 'waiting']) {
    await setMatching(state);
    const { body } = await get();
    assert.equal(body.matchingState, state);
    assert.deepEqual([body.problems, body.payment.problems, body.refunds[0].arrivedAt], [[], [], null]);
    assert.deepEqual(typesOf(body), ['payment.paid', 'refund.created']);
  }
});

test('the story shows nothing of another run or another payment', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await handle(
    message('payment.paid', '09:00:00'),
    message('payment.failed', '09:00:00', { runId: OTHER_RUN_ID }),
    message('payment.created', '09:00:00', { runId: OTHER_RUN_ID, ...asPayment('pay_onlyThere') }),
    refundMessage('refund.created', '09:00:00', { refundId: 'rfd_otherRun' }),
  );
  await addOrder('failed', at('08:00:00'), at('08:00:00'), OTHER_RUN_ID);
  await addLine('line_there1', 'debit', at('09:00:00'), { runId: OTHER_RUN_ID, match: {} });
  await addProblem(1, 'DOUBLE_DEBIT', [['payment', PAYMENT_ID]], { runId: OTHER_RUN_ID });
  await setMatching('done');

  const { body } = await get();
  assert.deepEqual(typesOf(body), ['payment.paid', 'refund.created']);
  assert.deepEqual([body.problems, body.otherPaymentIds, body.movements.length], [[], [], 2]);
  assert.equal((await get('pay_onlyThere', OTHER_RUN_ID)).status, 200);
});

test('unknown payments and runs get a 404, whatever the id looks like', async () => {
  await handle(message('payment.paid', '09:00:00'));
  for (const id of ['pay_unknown1', 'nonsense', PAYMENT_ID.toLowerCase(), '%E2%82%B9', "pay_'%20OR%201=1"]) {
    const { status, body } = await get(id);
    assert.deepEqual([status, body.error.code], [404, 'PAYMENT_NOT_FOUND'], id);
  }
  for (const runId of [OTHER_RUN_ID, 'nonsense']) {
    const { status, body } = await get(PAYMENT_ID, runId);
    assert.deepEqual([status, body.error.code], [404, 'RUN_NOT_FOUND'], runId);
  }
});

test('a longer story takes no more queries than a short one', async (t) => {
  let queries = 0;
  const getConnection = async () => {
    const connection = await pool.getConnection();
    const query = (...args) => {
      queries += 1;
      return connection.query(...args);
    };
    return { query, rollback: () => connection.rollback(), release: () => connection.release() };
  };
  const counted = await startServer(t, { pool: { getConnection } });
  const countQueries = async () => {
    queries = 0;
    const { body } = await get(PAYMENT_ID, RUN_ID, counted);
    return { queries, body };
  };
  await handle(message('payment.paid', '09:00:00'));
  await addProblem(1, 'CONFIRMED_NOT_SETTLED', [['payment', PAYMENT_ID]]);
  await setMatching('done');
  const short = await countQueries();

  for (let i = 10; i < 30; i += 1) {
    const refundId = `rfd_number${i}`;
    await handle(refundMessage('refund.created', '10:00:00', { refundId }));
    await addProblem(i, 'REFUND_LATE', [['payment', PAYMENT_ID], ['refund', refundId]]);
  }
  const long = await countQueries();

  assert.equal(long.body.problems.length, 21);
  assert.equal(gapsOf(long.body).length, 21);
  assert.equal(long.body.movements.length, 21);
  assert.equal(long.queries, short.queries);
});
