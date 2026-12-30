import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPool } from '../src/database.js';
import { createDoorbell } from '../src/worker/doorbell.js';
import { handleNextMessage, startWorker } from '../src/worker/worker.js';
import { freshDatabase, testDb } from './helpers/database.js';
import { addRun, paymentMessage } from './helpers/examples.js';
import { gate, messageRows, saveMessages, until } from './helpers/messages.js';

let pool;

before(async () => {
  pool = await freshDatabase();
  // Stands for the payments table: what a handler writes in the message's transaction.
  await pool.query('CREATE TABLE handled (message_id BIGINT NOT NULL, worker VARCHAR(20) NOT NULL)');
});
after(() => pool.end());

beforeEach(async (t) => {
  await pool.query('DELETE FROM runs');
  await pool.query('DELETE FROM handled');
  await addRun(pool);
  t.mock.method(console, 'error', () => {});
});

const saveMany = (count) =>
  saveMessages(pool, Array.from({ length: count }, (_, i) => paymentMessage({ eventId: `evt_${100000 + i}` })));

// Every worker gets a pool of its own, so nothing is shared between them except the database.
function ownPool(t) {
  const own = createPool(testDb);
  t.after(() => own.end());
  return own;
}

const handleAs = (worker) => (connection, message) =>
  connection.query('INSERT INTO handled (message_id, worker) VALUES (?, ?)', [message.id, worker]);

async function handledRows() {
  const [rows] = await pool.query('SELECT message_id AS id, worker FROM handled ORDER BY message_id');
  return rows;
}

const waitingCount = async () => (await messageRows(pool)).filter((row) => row.state === 'waiting').length;

test('messages are handled in the order they came and marked done', async () => {
  await saveMany(3);
  const seen = [];
  const handle = async (connection, message) => seen.push(message.id);

  while (await handleNextMessage(pool, handle));

  const rows = await messageRows(pool);
  assert.deepEqual(seen, rows.map((row) => row.id));
  for (const row of rows) {
    assert.equal(row.state, 'done');
    assert.equal(row.attempts, 1);
    assert.ok(row.finished_at instanceof Date);
  }
});

test('when handling fails, what it wrote is undone and only an error code is kept', async () => {
  await saveMany(1);

  await handleNextMessage(pool, async (connection, message) => {
    await handleAs('failing')(connection, message);
    throw new Error('could not read pay_9sXb3Rk1 for 49900');
  });

  const [row] = await messageRows(pool);
  assert.equal(row.state, 'waiting');
  assert.equal(row.attempts, 1);
  assert.equal(row.last_error, 'UNEXPECTED_ERROR');
  assert.deepEqual(await handledRows(), []);
  const logged = console.error.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  assert.match(logged, new RegExp(`Message ${row.id} failed`));
  assert.doesNotMatch(logged, /49900|pay_/);
});

test('a failing message waits 1, 5, 25 and 125 seconds, and is parked after the fifth failure', async () => {
  await saveMany(1);
  const failWithCode = () => {
    throw Object.assign(new Error(), { code: 'ER_SOMETHING' });
  };

  const waits = [];
  for (let failure = 1; failure <= 5; failure += 1) {
    // Stands for the waiting time having passed.
    await pool.query('UPDATE messages SET next_attempt_at = NOW(3)');
    assert.equal(await handleNextMessage(pool, failWithCode), true);
    const [[row]] = await pool.query(
      `SELECT state, attempts, last_error, TIMESTAMPDIFF(MICROSECOND, NOW(3), next_attempt_at) / 1e6 AS wait
       FROM messages`,
    );
    assert.equal(row.attempts, failure);
    assert.equal(row.last_error, 'ER_SOMETHING');
    assert.equal(row.state, failure < 5 ? 'waiting' : 'parked');
    // Until its time comes nobody gets it, and once parked nobody gets it at all.
    assert.equal(await handleNextMessage(pool, failWithCode), false);
    waits.push(Math.ceil(row.wait));
  }
  assert.deepEqual(waits.slice(0, 4), [1, 5, 25, 125]);
});

test('a failing message does not hold up the ones behind it', async () => {
  await saveMany(3);
  const [{ id: broken }] = await messageRows(pool);
  const handle = async (connection, message) => {
    if (message.id === broken) throw new Error();
  };

  while (await handleNextMessage(pool, handle));

  assert.deepEqual((await messageRows(pool)).map((row) => row.state), ['waiting', 'done', 'done']);
});

test('two workers hold two different messages at once, and a third finds nothing', async (t) => {
  await saveMany(2);
  const { opened, open } = gate();
  const held = [];
  const hold = async (connection, message) => {
    held.push(message.id);
    await opened;
  };

  const first = handleNextMessage(ownPool(t), hold);
  const second = handleNextMessage(ownPool(t), hold);
  await until('both workers to hold a message', () => held.length === 2);
  const third = await handleNextMessage(ownPool(t), handleAs('third'));
  open();
  await Promise.all([first, second]);

  assert.equal(third, false);
  assert.equal(new Set(held).size, 2);
});

test('six workers share 300 messages and none is handled twice', async (t) => {
  await saveMany(300);
  const names = ['a', 'b', 'c', 'd', 'e', 'f'];
  const stops = names.map((name) => startWorker({ pool: ownPool(t), handle: handleAs(name), idleMs: 20 }));

  await until('all messages to be done', async () => (await waitingCount()) === 0);
  await Promise.all(stops.map((stop) => stop()));

  const rows = await handledRows();
  assert.deepEqual(rows.map((row) => row.id), (await messageRows(pool)).map((row) => row.id));
  assert.ok(new Set(rows.map((row) => row.worker)).size > 1, 'more than one worker took part');
});

test('new messages can be saved while a worker is holding one', async () => {
  await saveMany(1);
  const { opened, open } = gate();
  let saved = false;
  const working = handleNextMessage(pool, async () => {
    saveMessages(pool, [paymentMessage({ eventId: 'evt_arrivesNow' })]).then(() => (saved = true));
    await opened;
  });
  try {
    await until('the new message to be saved', () => saved, 2000);
  } finally {
    open();
    await working;
  }
});

test('the message of a worker process that is killed is picked up again', async (t) => {
  await saveMany(1);
  const child = fork(path.join(import.meta.dirname, 'helpers', 'stuck-worker.js'));
  t.after(() => child.kill('SIGKILL'));
  const [heldId] = await once(child, 'message');

  // While that worker lives, the message is its own.
  assert.equal(await handleNextMessage(pool, handleAs('too early')), false);
  child.kill('SIGKILL');
  await once(child, 'exit');
  const stop = startWorker({ pool, handle: handleAs('second'), idleMs: 20 });
  await until('the message to be done', async () => (await waitingCount()) === 0);
  await stop();

  assert.deepEqual(await handledRows(), [{ id: heldId, worker: 'second' }]);
});

test('a worker survives losing its connection, and goes on with the next message', async () => {
  await saveMany(2);
  const [{ id: unlucky }] = await messageRows(pool);
  const handle = async (connection, message) => {
    await handleAs('worker')(connection, message);
    if (message.id !== unlucky) return;
    const [[{ me }]] = await connection.query('SELECT CONNECTION_ID() AS me');
    await pool.query('KILL ?', [me]);
    await connection.query('SELECT 1');
  };

  const stop = startWorker({ pool, handle, idleMs: 20 });
  await until('the second message to be done', async () => (await waitingCount()) === 1);
  await stop();

  const [first, second] = await messageRows(pool);
  assert.equal(first.attempts, 1);
  assert.match(first.last_error, /^[A-Z_]+$/);
  assert.equal(second.state, 'done');
  assert.deepEqual(await handledRows(), [{ id: second.id, worker: 'worker' }]);
});

test('a worker survives a deadlock, and the message waits for another try', async (t) => {
  await saveMany(1);
  await pool.query('CREATE TABLE IF NOT EXISTS pair (id INT PRIMARY KEY, n INT NOT NULL)');
  await pool.query('REPLACE INTO pair VALUES (1, 0), (2, 0)');
  const other = await ownPool(t).getConnection();
  await other.beginTransaction();
  // MySQL ends the transaction that has changed the fewest rows. These rows make sure that's the worker's.
  await other.query('INSERT INTO handled (message_id, worker) VALUES ?', [Array(50).fill([0, 'other'])]);
  await other.query('UPDATE pair SET n = 1 WHERE id = 2');
  let blocked;

  await handleNextMessage(pool, async (connection) => {
    await connection.query('UPDATE pair SET n = 2 WHERE id = 1');
    blocked = other.query('UPDATE pair SET n = 1 WHERE id = 1');
    await connection.query('UPDATE pair SET n = 2 WHERE id = 2');
  });
  await blocked;
  await other.rollback();
  other.release();

  const [row] = await messageRows(pool);
  assert.equal(row.state, 'waiting');
  assert.equal(row.last_error, 'ER_LOCK_DEADLOCK');
});

test('a worker keeps trying while the database is down, and can still be stopped', async (t) => {
  const deadPool = createPool({ ...testDb, port: 1 });
  t.after(() => deadPool.end());

  const stop = startWorker({ pool: deadPool, handle: handleAs('nobody'), databaseDownMs: 10 });
  await until('three failed tries', () => console.error.mock.callCount() >= 3);
  await stop();
});

test('stopping lets the current message finish and takes no other', async () => {
  await saveMany(2);
  const started = gate();
  const finish = gate();
  const stop = startWorker({
    pool,
    handle: async (connection, message) => {
      started.open();
      await finish.opened;
      await handleAs('worker')(connection, message);
    },
  });
  await started.opened;

  const stopped = stop();
  finish.open();
  await stopped;

  assert.deepEqual((await messageRows(pool)).map((row) => row.state), ['done', 'waiting']);
  assert.equal((await handledRows()).length, 1);
});

test('a worker with nothing to do asks once per waiting time, and stops at once', async () => {
  let asked = 0;
  const countingPool = {
    getConnection: () => {
      asked += 1;
      return pool.getConnection();
    },
  };
  const stop = startWorker({ pool: countingPool, handle: handleAs('idle'), idleMs: 200 });
  await sleep(700);
  assert.ok(asked >= 2 && asked <= 4, `asked ${asked} times in 700 ms`);
  await stop();

  const slow = startWorker({ pool, handle: handleAs('idle'), idleMs: 60_000 });
  await sleep(100);
  const before = Date.now();
  await slow();
  assert.ok(Date.now() - before < 1000);
});

// Counts what a worker asks the database, through the same pool.
function countingQueries(t) {
  const own = ownPool(t);
  const count = { asked: 0 };
  const getConnection = own.getConnection.bind(own);
  own.getConnection = () => {
    count.asked += 1;
    return getConnection();
  };
  return { own, count };
}

test('a worker with a doorbell leaves the database alone until it rings', async (t) => {
  const { own, count } = countingQueries(t);
  const doorbell = createDoorbell();
  const stop = startWorker({ pool: own, handle: handleAs('bell'), doorbell, idleMs: 10 });
  await until('the first look', () => count.asked === 1);
  await sleep(300);
  assert.equal(count.asked, 1);

  await saveMany(1);
  doorbell.ring();
  await until('the message to be done', async () => (await waitingCount()) === 0, 2000);
  await stop();
});

test('a bell that rings while the worker is looking is not missed', async (t) => {
  const own = ownPool(t);
  const doorbell = createDoorbell();
  const getConnection = own.getConnection.bind(own);
  let looks = 0;
  own.getConnection = async () => {
    looks += 1;
    // After the worker noted the count and before it has found nothing.
    if (looks === 1) doorbell.ring();
    return getConnection();
  };
  const stop = startWorker({ pool: own, handle: handleAs('bell'), doorbell, idleMs: 10 });
  await until('a second look', () => looks === 2, 2000);
  await stop();
});

test('a worker with a doorbell still tries a failed message again when it is due', async (t) => {
  await saveMany(1);
  await pool.query('UPDATE messages SET next_attempt_at = NOW(3) + INTERVAL 1 SECOND');
  const stop = startWorker({ pool: ownPool(t), handle: handleAs('bell'), doorbell: createDoorbell(), idleMs: 10 });
  await until('the message to be done', async () => (await waitingCount()) === 0, 4000);
  await stop();
});
