import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { freshDatabase } from './helpers/database.js';
import { addRun, bankLine, OTHER_RUN_ID, RUN_ID } from './helpers/examples.js';
import { send, startServer } from './helpers/server.js';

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

const sendLines = (lines, runId = RUN_ID, options) => send(`${address}/feeds/bank-lines`, { runId, lines }, options);

async function savedLines() {
  const [rows] = await pool.query('SELECT * FROM bank_lines ORDER BY run_id, line_id');
  return rows;
}

function assertRefused({ status, body }, expectedStatus, code, message = /./) {
  assert.equal(status, expectedStatus, JSON.stringify(body));
  assert.equal(body.error.code, code);
  assert.match(body.error.message, message);
}

test('bank lines are saved as they were sent', async () => {
  const debit = bankLine({ postedAt: '2026-12-28T09:14:30.120Z' });
  const credit = bankLine({ lineId: 'line_zzzzzz', direction: 'credit', amountPaise: 1, bankReference: null });

  assert.deepEqual(await sendLines([credit, debit]), { status: 200, body: { received: 2 } });

  assert.deepEqual(await savedLines(), [
    {
      run_id: RUN_ID,
      line_id: 'line_c4Wn8Zp2',
      direction: 'debit',
      amount_paise: 49900,
      bank_reference: '636312345678',
      posted_at: new Date('2026-12-28T09:14:30.120Z'),
    },
    {
      run_id: RUN_ID,
      line_id: 'line_zzzzzz',
      direction: 'credit',
      amount_paise: 1,
      bank_reference: null,
      posted_at: new Date(credit.postedAt),
    },
  ]);
});

test('a line that comes again is kept as it first was, also inside one batch', async () => {
  await sendLines([bankLine({ amountPaise: 100 }), bankLine({ amountPaise: 200 })]);
  const answer = await sendLines([bankLine({ amountPaise: 300 }), bankLine({ lineId: 'line_newOne' })]);

  assert.deepEqual(answer, { status: 200, body: { received: 2 } });
  assert.deepEqual((await savedLines()).map((line) => [line.line_id, line.amount_paise]), [
    ['line_c4Wn8Zp2', 100],
    ['line_newOne', 49900],
  ]);
});

test('the same line id in two runs is two lines', async () => {
  await addRun(pool, OTHER_RUN_ID);
  await sendLines([bankLine({ amountPaise: 100 })]);
  await sendLines([bankLine({ amountPaise: 200 })], OTHER_RUN_ID);
  assert.deepEqual((await savedLines()).map((line) => line.amount_paise), [100, 200]);
});

test('a wrong field is refused and named, and nothing of the batch is saved', async () => {
  const cases = {
    lineId: ['c4Wn8Zp2', 'line_x', null],
    direction: ['DEBIT', 'out', undefined],
    amountPaise: [0, -49900, 499.5, '49900', 1_000_000_001],
    bankReference: ['12345', 636312345678, undefined],
    postedAt: ['28/12/2026', '2026-12-28', '2026-02-30T00:00:00Z', null],
  };
  for (const [field, values] of Object.entries(cases)) {
    for (const value of values) {
      const answer = await sendLines([bankLine({ lineId: 'line_goodOne' }), bankLine({ [field]: value })]);
      assertRefused(answer, 400, 'INVALID_MESSAGE', new RegExp(`^lines\\[1\\]\\.${field} must `));
    }
  }
  assertRefused(await sendLines([null]), 400, 'INVALID_MESSAGE', /^lines\[0\] must be an object/);
  assert.deepEqual(await savedLines(), []);
});

test('a batch holds 1 to 500 lines, is signed, and belongs to a run that exists', async () => {
  const many = (count) => Array.from({ length: count }, (_, i) => bankLine({ lineId: `line_${100000 + i}` }));
  assert.deepEqual((await sendLines(many(500))).body, { received: 500 });
  for (const lines of [undefined, {}, [], many(501)]) {
    assertRefused(await sendLines(lines), 400, 'INVALID_MESSAGE', /^lines must be a list of 1 to 500 lines/);
  }
  assertRefused(await sendLines(many(1), OTHER_RUN_ID), 404, 'RUN_NOT_FOUND');
  assertRefused(await sendLines(many(1), RUN_ID, { signature: 'no' }), 401, 'BAD_SIGNATURE');
});

test('batches with the same lines, sent at the same moment in opposite directions, are all saved', async () => {
  const lines = Array.from({ length: 200 }, (_, i) => bankLine({ lineId: `line_${100000 + i}` }));
  const batches = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? lines : lines.toReversed()));
  const answers = await Promise.all(batches.map((batch) => sendLines(batch)));
  assert.deepEqual(answers.map((answer) => answer.status), Array(20).fill(200));
  assert.equal((await savedLines()).length, 200);
});
