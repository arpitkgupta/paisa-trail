// What a finished check shows: GET /problems, and the problems in the summary and the payment list.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { saveResult } from '../src/matching/save-result.js';
import { freshDatabase } from './helpers/database.js';
import { addRun, OTHER_RUN_ID, RUN_ID } from './helpers/examples.js';
import { startServer } from './helpers/server.js';

const CODES = [
  'DEBITED_NOT_CONFIRMED',
  'CONFIRMED_NOT_SETTLED',
  'DOUBLE_DEBIT',
  'AMOUNT_MISMATCH',
  'REFUND_LATE',
  'UNMATCHED',
];
const START = new Date('2026-12-28T09:00:00.000Z');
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

async function get(page, query = {}, runId = RUN_ID) {
  const response = await fetch(`${address}/api/runs/${runId}/${page}?${new URLSearchParams(query)}`);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

const problem = (code, changes = {}) => ({
  code,
  amountPaise: 100,
  reason: 'A reason.',
  orderIds: [],
  paymentIds: [],
  refundIds: [],
  lineIds: [],
  ...changes,
});

const save = (problems, { runId = RUN_ID, moneyAtRiskPaise = 0 } = {}) =>
  saveResult(pool, runId, { matches: [], problems, moneyAtRiskPaise });

const addPayments = (ids) =>
  pool.query(
    'INSERT INTO payments (run_id, payment_id, order_id, amount_paise, method, status, started_at, updated_at) VALUES ?',
    [ids.map((id) => [RUN_ID, id, 'ord_aaaaaa', 100, 'upi', 'paid', START, START])],
  );

test('a problem has exactly the agreed fields, with its lines in full', async () => {
  await pool.query('INSERT INTO bank_lines VALUES ?', [
    [
      [RUN_ID, 'line_aaaaaa', 'credit', 49900, null, new Date('2026-12-28T11:00:00Z')],
      [RUN_ID, 'line_bbbbbb', 'debit', 49900, '636312345678', START],
    ],
  ]);
  const ids = { orderIds: ['ord_aaaaaa', 'ord_bbbbbb'], paymentIds: ['pay_aaaaaa', 'pay_bbbbbb'], refundIds: ['rfd_aaaaaa'] };
  await save([problem('DOUBLE_DEBIT', { ...ids, reason: '₹499.00 is missing.', lineIds: ['line_aaaaaa', 'line_bbbbbb'] })]);

  assert.deepEqual(await get('problems'), {
    problems: [
      {
        code: 'DOUBLE_DEBIT',
        amountPaise: 100,
        reason: '₹499.00 is missing.',
        ...ids,
        lines: [
          { lineId: 'line_bbbbbb', direction: 'debit', amountPaise: 49900, bankReference: '636312345678', postedAt: START.toISOString() },
          { lineId: 'line_aaaaaa', direction: 'credit', amountPaise: 49900, bankReference: null, postedAt: '2026-12-28T11:00:00.000Z' },
        ],
      },
    ],
    nextCursor: null,
  });
});

test('pages of any size show every problem once and in order, also for one code', async () => {
  const problems = Array.from({ length: 23 }, (_, i) =>
    problem(i < 12 ? 'REFUND_LATE' : 'UNMATCHED', { amountPaise: i + 1, paymentIds: [`pay_${100000 + i}`] }),
  );
  await save(problems);
  const amounts = problems.map((one) => one.amountPaise);
  for (const [query, expected] of [
    [{}, amounts],
    [{ code: '' }, amounts],
    [{ code: 'UNMATCHED' }, amounts.slice(12)],
    [{ code: 'DOUBLE_DEBIT' }, []],
  ]) {
    for (const limit of [1, 5, 11, 12, 23, 100]) {
      const seen = [];
      let cursor = '';
      do {
        const page = await get('problems', { ...query, limit, cursor });
        assert.ok(page.problems.length <= limit);
        seen.push(...page.problems.map((one) => one.amountPaise));
        cursor = page.nextCursor;
      } while (cursor !== null);
      assert.deepEqual(seen, expected, JSON.stringify({ query, limit }));
    }
  }
});

test('a wrong code, limit or cursor gets 400 and is named', async () => {
  const cursorOf = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const cases = {
    code: ['LATE', 'refund_late'],
    limit: ['0', '101', 'x'],
    cursor: ['x', cursorOf(null), cursorOf({}), cursorOf({ problemNo: '1' }), cursorOf({ problemNo: 1.5 })],
  };
  for (const [name, values] of Object.entries(cases)) {
    for (const value of values) {
      const response = await fetch(`${address}/api/runs/${RUN_ID}/problems?${new URLSearchParams({ [name]: value })}`);
      const { error } = await response.json();
      assert.deepEqual([response.status, error.code], [400, 'INVALID_QUERY'], `${name}=${value}`);
      assert.match(error.message, new RegExp(`^${name} `));
    }
  }
});

test('the summary has all six codes in order, with their counts and amounts', async () => {
  await save(
    [problem('DEBITED_NOT_CONFIRMED', { amountPaise: 300 }), problem('UNMATCHED', { amountPaise: 50 }), problem('UNMATCHED')],
    { moneyAtRiskPaise: 450 },
  );
  const { matching, moneyAtRiskPaise, problems } = await get('summary');

  assert.equal(matching.state, 'done');
  assert.ok(Math.abs(Date.parse(matching.finishedAt) - Date.now()) < 60_000);
  assert.equal(moneyAtRiskPaise, 450);
  assert.deepEqual(problems, CODES.map((code) => {
    const [count, amountPaise] = { DEBITED_NOT_CONFIRMED: [1, 300], UNMATCHED: [2, 150] }[code] ?? [0, 0];
    return { code, count, amountPaise };
  }));
});

test('a check that found nothing says zero, not "not checked"', async () => {
  await save([]);
  const { matching, moneyAtRiskPaise, problems } = await get('summary');
  assert.deepEqual([matching.state, moneyAtRiskPaise], ['done', 0]);
  assert.deepEqual(problems, CODES.map((code) => ({ code, count: 0, amountPaise: 0 })));
});

test('the payment list shows each code once, in the agreed order, and can be filtered by one', async () => {
  await addPayments(['pay_aaaaaa', 'pay_bbbbbb', 'pay_cccccc']);
  await save([
    problem('DEBITED_NOT_CONFIRMED', { paymentIds: ['pay_bbbbbb'] }),
    problem('AMOUNT_MISMATCH', { paymentIds: ['pay_aaaaaa'] }),
    problem('AMOUNT_MISMATCH', { paymentIds: ['pay_aaaaaa'] }),
    problem('REFUND_LATE', { paymentIds: ['pay_bbbbbb'] }),
    problem('UNMATCHED', { paymentIds: ['pay_aaaaaa', 'pay_bbbbbb'] }),
  ]);
  const list = async (query) => (await get('payments', query)).payments.map((one) => [one.paymentId, one.problems]);
  const a = ['pay_aaaaaa', ['AMOUNT_MISMATCH', 'UNMATCHED']];
  const b = ['pay_bbbbbb', ['DEBITED_NOT_CONFIRMED', 'REFUND_LATE', 'UNMATCHED']];

  assert.deepEqual(await list(), [['pay_cccccc', []], b, a]);
  assert.deepEqual(await list({ problem: 'UNMATCHED' }), [b, a]);
  assert.deepEqual(await list({ problem: 'AMOUNT_MISMATCH' }), [a]);
  assert.deepEqual(await list({ problem: 'DOUBLE_DEBIT' }), []);
  assert.deepEqual(await list({ problem: 'UNMATCHED', status: 'paid', q: 'pay_aaaaaa' }), [a]);
  const { payments, nextCursor } = await get('payments', { problem: 'UNMATCHED', limit: 1 });
  assert.equal(payments[0].paymentId, 'pay_bbbbbb');
  assert.deepEqual(await list({ problem: 'UNMATCHED', cursor: nextCursor }), [a]);
});

test('until a new check is done, nothing of the earlier one is shown', async () => {
  await addPayments(['pay_aaaaaa']);
  await save([problem('UNMATCHED', { paymentIds: ['pay_aaaaaa'] })], { moneyAtRiskPaise: 100 });
  for (const state of ['waiting', 'not_run']) {
    await pool.query('UPDATE runs SET matching_state = ?', [state]);
    const { matching, moneyAtRiskPaise, problems } = await get('summary');
    assert.deepEqual({ matching, moneyAtRiskPaise, problems }, {
      matching: { state, finishedAt: null },
      moneyAtRiskPaise: null,
      problems: [],
    });
    assert.deepEqual(await get('problems'), { problems: [], nextCursor: null });
    assert.deepEqual((await get('payments')).payments[0].problems, []);
    assert.deepEqual((await get('payments', { problem: 'UNMATCHED' })).payments, []);
  }
});

test('one run never shows the problems of another, even when their ids are the same', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await addPayments(['pay_aaaaaa']);
  await save([]);
  await save([problem('UNMATCHED', { paymentIds: ['pay_aaaaaa'] })], { runId: OTHER_RUN_ID, moneyAtRiskPaise: 100 });
  assert.deepEqual((await get('problems')).problems, []);
  assert.equal((await get('summary')).moneyAtRiskPaise, 0);
  assert.deepEqual((await get('payments')).payments[0].problems, []);
  assert.deepEqual((await get('payments', { problem: 'UNMATCHED' })).payments, []);
  assert.equal((await get('problems', {}, OTHER_RUN_ID)).problems.length, 1);
});
