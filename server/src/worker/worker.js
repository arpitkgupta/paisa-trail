import { setTimeout as sleep } from 'node:timers/promises';
import { describeForLog } from '../intake/errors.js';
import { claimMessage, markDone, nextDueIn, recordFailure } from './queue.js';

// The longest a timer can run: about 24 days.
const LONGEST_WAIT_MS = 2 ** 31 - 1;

// Handles saved messages one at a time until it's stopped. `handle(connection, message)` does the real work, inside
// the same transaction that marks the message done. Returns a function that lets the current message finish and then stops.
//
// Without a doorbell it looks for a message every `idleMs`. With one it leaves the database alone until the bell rings or
// a retry is due, so a site nobody is using can go to sleep.
export function startWorker({ pool, handle, doorbell, idleMs = 500, databaseDownMs = 2000 }) {
  const stopping = new AbortController();
  const finished = run();

  async function run() {
    while (!stopping.signal.aborted) {
      const seen = doorbell?.rings;
      try {
        const foundOne = await handleNextMessage(pool, handle);
        if (!foundOne) await (doorbell ? waitForBell(seen) : wait(idleMs));
      } catch (error) {
        console.error(`Worker: trying again in ${databaseDownMs} ms\n${describeForLog(error)}`);
        await wait(databaseDownMs);
      }
    }
  }

  // Stopping ends the wait early, and that isn't an error.
  const wait = (ms, signal = stopping.signal) => sleep(ms, undefined, { signal }).catch(() => {});

  async function waitForBell(seen) {
    const dueIn = await nextDueIn(pool);
    const bell = new AbortController();
    doorbell.after(seen).then(() => bell.abort());
    await wait(dueIn === null ? LONGEST_WAIT_MS : Math.max(dueIn, idleMs), AbortSignal.any([stopping.signal, bell.signal]));
  }

  return async function stop() {
    stopping.abort();
    await finished;
  };
}

// Returns false when no message is due. An error while handling a message is recorded on that message; an error is
// thrown only when the database can't be used.
export async function handleNextMessage(pool, handle) {
  const connection = await pool.getConnection();
  let message;
  try {
    // With READ COMMITTED every read sees what other workers have saved by then. MySQL's default would keep showing
    // the data as it was at this transaction's first read. SET TRANSACTION changes only the next transaction.
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    message = await claimMessage(connection);
    if (message) {
      await handle(connection, message);
      await markDone(connection, message.id);
    }
    await connection.commit();
    connection.release();
  } catch (error) {
    await undo(connection);
    if (!message) throw error;
    console.error(`Message ${message.id} failed\n${describeForLog(error)}`);
    await recordFailure(pool, message.id, error);
  }
  return Boolean(message);
}

// If the connection is lost there's nobody to send ROLLBACK to: MySQL then undoes the transaction by itself.
async function undo(connection) {
  try {
    await connection.rollback();
    connection.release();
  } catch {
    connection.destroy();
  }
}
