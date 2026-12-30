import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createPool } from '../src/database.js';
import { checkNextRun } from '../src/matching/check-run.js';
import { createDoorbell } from '../src/worker/doorbell.js';
import { updatePayment } from '../src/worker/update-payment.js';
import { startWorker } from '../src/worker/worker.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, bankLine, order, OTHER_RUN_ID, paymentMessage, RUN_ID } from './helpers/examples.js';
import { gate, saveMessages, until } from './helpers/messages.js';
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
  t.mock.method(console, 'error', () => {});
});

function ownPool(t) {
  const own = createPool(testDb);
  t.after(() => own.end());
  return own;
}

const post = (path, body) => send(address + path, body);
const askForCheck = (runId = RUN_ID) => post('/feeds/check', { runId });
const nothingFound = () => ({ matches: [], problems: [], moneyAtRiskPaise: 0 });

async function runRow(runId = RUN_ID) {
  const [[run]] = await pool.query('SELECT * FROM runs WHERE id = ?', [runId]);
  return run;
}
const stateOf = async (runId) => (await runRow(runId)).matching_state;

// The bank took the money for an order that failed. The message is left for a worker to handle.
async function addDebitedNotConfirmed(runId = RUN_ID) {
  await post('/feeds/orders', { runId, orders: [order()] });
  await saveMessages(pool, [paymentMessage({ runId, type: 'payment.failed' })]);
  await post('/feeds/bank-lines', { runId, lines: [bankLine()] });
}

async function problemRows(runId = RUN_ID) {
  const [rows] = await pool.query(
    `SELECT code, amount_paise AS amountPaise, kind, record_id AS id
     FROM problems JOIN problem_records USING (run_id, problem_no) WHERE run_id = ? ORDER BY problem_no, kind`,
    [runId],
  );
  return rows;
}

test('asking for a check is noted, safe to repeat, and refused for a run that does not exist', async () => {
  assert.equal(await stateOf(), 'not_run');
  for (let i = 0; i < 2; i += 1) {
    assert.deepEqual(await askForCheck(), { status: 202, body: { accepted: true } });
    assert.equal(await stateOf(), 'waiting');
  }
  assert.equal((await askForCheck(OTHER_RUN_ID)).body.error.code, 'RUN_NOT_FOUND');
  assert.equal((await askForCheck('run_x')).body.error.code, 'INVALID_MESSAGE');
  assert.equal((await send(`${address}/feeds/check`, { runId: RUN_ID }, { signature: 'no' })).status, 401);
});

test('a check saves the matches, the problems and the money at risk', async (t) => {
  await addDebitedNotConfirmed();
  await askForCheck();
  const stop = startWorker({ pool: ownPool(t), handle: updatePayment, check: checkNextRun, idleMs: 10 });
  await until('the check to be done', async () => (await stateOf()) === 'done');
  await stop();

  const [matches] = await pool.query('SELECT * FROM line_matches');
  assert.deepEqual(matches.map((row) => ({ ...row })), [
    { run_id: RUN_ID, line_id: 'line_c4Wn8Zp2', payment_id: 'pay_9sXb3Rk1', refund_id: null, matched_by: 'reference' },
  ]);
  const problem = { code: 'DEBITED_NOT_CONFIRMED', amountPaise: 49900 };
  assert.deepEqual((await problemRows()).map((row) => ({ ...row })), [
    { ...problem, kind: 'order', id: 'ord_7Kd02mQx' },
    { ...problem, kind: 'payment', id: 'pay_9sXb3Rk1' },
    { ...problem, kind: 'line', id: 'line_c4Wn8Zp2' },
  ]);
  const run = await runRow();
  assert.equal(run.money_at_risk_paise, 49900);
  assert.ok(Math.abs(run.matched_at - Date.now()) < 60_000);
});

test('a check waits for messages that are waiting, not for parked ones', async () => {
  await saveMessages(pool, [paymentMessage(), paymentMessage({ eventId: 'evt_parked' })]);
  await pool.query("UPDATE messages SET state = 'parked' WHERE event_id = 'evt_parked'");
  await askForCheck();
  assert.equal(await checkNextRun(pool), 'nothing');
  await pool.query("UPDATE messages SET state = 'done' WHERE event_id <> 'evt_parked'");
  assert.equal(await checkNextRun(pool), 'checked');
  assert.equal(await stateOf(), 'done');
  assert.equal(await checkNextRun(pool), 'nothing');
});

test('checking again replaces the whole old result, and leaves other runs alone', async () => {
  await addRun(pool, OTHER_RUN_ID);
  for (const runId of [RUN_ID, OTHER_RUN_ID]) {
    await post('/feeds/bank-lines', { runId, lines: [bankLine(), bankLine({ lineId: 'line_second' })] });
    await askForCheck(runId);
    assert.equal(await checkNextRun(pool), 'checked');
  }
  assert.equal((await runRow()).money_at_risk_paise, 99800);

  // Now the shop's order and the payment are there too, so both lines are matched.
  await post('/feeds/orders', { runId: RUN_ID, orders: [order({ status: 'paid' })] });
  await pool.query(
    `INSERT INTO payments (run_id, payment_id, order_id, amount_paise, method, bank_reference, status, started_at, updated_at)
     VALUES (?, 'pay_9sXb3Rk1', 'ord_7Kd02mQx', 49900, 'upi', '636312345678', 'paid', NOW(), NOW())`,
    [RUN_ID],
  );
  await askForCheck();
  await checkNextRun(pool);

  assert.deepEqual([...new Set((await problemRows()).map((row) => row.code))], ['DOUBLE_DEBIT']);
  assert.equal((await runRow()).money_at_risk_paise, 49900);
  assert.equal((await problemRows(OTHER_RUN_ID)).length, 2);
});

test('two workers never check one run at once, and one goes on with another run', async (t) => {
  await askForCheck();
  const { opened, open } = gate();
  const holding = gate();
  const slowPool = ownPool(t);
  // Holds the run in the middle of its transaction.
  const getConnection = slowPool.getConnection.bind(slowPool);
  slowPool.getConnection = async () => {
    const connection = await getConnection();
    const query = connection.query.bind(connection);
    connection.query = async (sql, values) => {
      if (/FROM orders/.test(sql)) {
        holding.open();
        await opened;
      }
      return query(sql, values);
    };
    return connection;
  };
  const first = checkNextRun(slowPool);
  await holding.opened;
  try {
    assert.equal(await checkNextRun(pool), 'busy');
    await addRun(pool, OTHER_RUN_ID);
    await askForCheck(OTHER_RUN_ID);
    assert.equal(await checkNextRun(pool), 'checked');
    assert.deepEqual([await stateOf(), await stateOf(OTHER_RUN_ID)], ['waiting', 'done']);

    // Asked again in the middle: the question must outlive the check that is going on.
    const again = askForCheck();
    open();
    assert.equal(await first, 'checked');
    assert.equal((await again).status, 202);
    assert.equal(await stateOf(), 'waiting');
  } finally {
    open();
  }
});

test('while a run is checked, a run that is not ready can still receive messages', async (t) => {
  await addRun(pool, OTHER_RUN_ID);
  await saveMessages(pool, [paymentMessage({ runId: OTHER_RUN_ID })]);
  await askForCheck(OTHER_RUN_ID);
  await askForCheck();
  let saving;
  const compare = () => {
    saving = saveMessages(ownPool(t), [paymentMessage({ runId: OTHER_RUN_ID, eventId: 'evt_during' })]).then(() => 'saved');
    return nothingFound();
  };
  assert.equal(await checkNextRun(pool, compare), 'checked');
  assert.equal(await saving, 'saved');
  assert.deepEqual([await stateOf(), await stateOf(OTHER_RUN_ID)], ['done', 'waiting']);
});

test('a check that fails half way changes nothing, and is tried once more', async () => {
  await addDebitedNotConfirmed();
  await pool.query("UPDATE messages SET state = 'parked'");
  await askForCheck();
  await checkNextRun(pool);
  const old = await problemRows();
  assert.equal(old.length, 1);

  await askForCheck();
  let tries = 0;
  let afterFailure;
  const failsOnce = () => {
    tries += 1;
    // The second problem has no code, so saving stops after the old result was deleted.
    const problem = { code: 'UNMATCHED', amountPaise: 1, reason: 'x', orderIds: [], paymentIds: [], refundIds: [], lineIds: [] };
    if (tries === 1) return { ...nothingFound(), problems: [problem, { ...problem, code: 'NO_SUCH_CODE' }] };
    afterFailure = problemRows();
    return nothingFound();
  };
  assert.equal(await checkNextRun(pool, failsOnce), 'checked');
  assert.equal(tries, 2);
  assert.deepEqual(await afterFailure, old);
  assert.equal(await stateOf(), 'done');
  assert.deepEqual(await problemRows(), []);
});

test('a check that keeps failing is given up, does not hold up others, and can be asked for again', async (t) => {
  await addDebitedNotConfirmed();
  await addRun(pool, OTHER_RUN_ID);
  await saveMessages(pool, [paymentMessage({ runId: OTHER_RUN_ID })]);
  await askForCheck();
  await askForCheck(OTHER_RUN_ID);
  let tries = 0;
  const check = (from) =>
    checkNextRun(from, ({ orders }) => {
      if (orders.length === 0) return nothingFound();
      tries += 1;
      throw new Error('about pay_9sXb3Rk1 and 49900');
    });
  const stop = startWorker({ pool: ownPool(t), handle: updatePayment, check, doorbell: createDoorbell(), idleMs: 10 });
  await until('both checks to be over', async () => (await stateOf()) === 'not_run' && (await stateOf(OTHER_RUN_ID)) === 'done');
  await stop();

  assert.equal(tries, 2);
  const logged = console.error.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  assert.match(logged, /Check of run_\w+ failed, try 2 of 2/);
  assert.doesNotMatch(logged, /pay_|49900/);
  await askForCheck();
  assert.equal(await checkNextRun(pool), 'checked');
  assert.equal(await stateOf(), 'done');
});

test('a check that loses its connection is tried again', async () => {
  await askForCheck();
  let tries = 0;
  const own = createPool(testDb);
  const getConnection = own.getConnection.bind(own);
  own.getConnection = async () => {
    const connection = await getConnection();
    tries += 1;
    if (tries === 1) {
      const [[{ me }]] = await connection.query('SELECT CONNECTION_ID() AS me');
      await pool.query('KILL ?', [me]);
    }
    return connection;
  };
  assert.equal(await checkNextRun(own), 'checked');
  await own.end();
  assert.equal(await stateOf(), 'done');
});

// The rest is about sleeping workers. `idleMs` is long, so only a bell or a due message can wake them in time.
const sleepy = (t, doorbell, options = {}) => {
  const stops = [1, 2, 3, 4].map(() =>
    startWorker({ pool: ownPool(t), handle: updatePayment, check: checkNextRun, doorbell, idleMs: 100, ...options }),
  );
  return () => Promise.all(stops.map((stop) => stop()));
};
const checkIsDone = () => until('the check to be done', async () => (await stateOf()) === 'done', 5000);

test('asking for a check wakes workers that sleep', async (t) => {
  const doorbell = createDoorbell();
  address = await startServer(t, { pool, wakeWorkers: doorbell.ring });
  const stop = sleepy(t, doorbell, { idleMs: 60_000 });
  await askForCheck();
  await checkIsDone();
  await stop();
});

test('a check asked for before a restart is run after it, without a bell', async (t) => {
  await addDebitedNotConfirmed();
  await askForCheck();
  const stop = sleepy(t, createDoorbell());
  await checkIsDone();
  await stop();
  assert.equal((await problemRows())[0].code, 'DEBITED_NOT_CONFIRMED');
});

test('a check runs after a message that is tried again later', async (t) => {
  await addDebitedNotConfirmed();
  await askForCheck();
  let failures = 0;
  const handle = (connection, message) => {
    if (failures === 0) {
      failures += 1;
      throw new Error('once');
    }
    return updatePayment(connection, message);
  };
  const stop = sleepy(t, createDoorbell(), { handle });
  await checkIsDone();
  await stop();
  assert.equal(failures, 1);
});

test('a check runs after the last message is parked', async (t) => {
  await addDebitedNotConfirmed();
  await pool.query('UPDATE messages SET attempts = 4');
  await askForCheck();
  const handle = () => {
    throw new Error('always');
  };
  const stop = sleepy(t, createDoorbell(), { handle });
  await checkIsDone();
  await stop();
  // The payment never came to be, so the bank's line has nothing to belong to.
  assert.equal((await problemRows())[0].code, 'UNMATCHED');
});

test('a sleeping worker runs the check when another program finished the last message and then died', async (t) => {
  await addDebitedNotConfirmed();
  await askForCheck();
  // The other program: it holds the message while our worker looks, then finishes it and is never seen again.
  const other = await ownPool(t).getConnection();
  await other.beginTransaction();
  await other.query('SELECT id FROM messages FOR UPDATE');
  const stop = sleepy(t, createDoorbell());
  await until('the workers to look', async () => (await pool.query('SELECT SLEEP(0.3)')) && true);
  assert.equal(await stateOf(), 'waiting');
  await other.query("UPDATE messages SET state = 'done'");
  await other.commit();
  other.release();
  await checkIsDone();
  await stop();
});

test('once the check is done, the workers leave the database alone', async (t) => {
  const doorbell = createDoorbell();
  const own = ownPool(t);
  let asked = 0;
  const getConnection = own.getConnection.bind(own);
  own.getConnection = () => {
    asked += 1;
    return getConnection();
  };
  await askForCheck();
  const stop = startWorker({ pool: own, handle: updatePayment, check: checkNextRun, doorbell, idleMs: 10 });
  await checkIsDone();
  await pool.query('SELECT SLEEP(0.2)');
  const afterwards = asked;
  await pool.query('SELECT SLEEP(0.3)');
  assert.equal(asked, afterwards);
  await stop();
});
