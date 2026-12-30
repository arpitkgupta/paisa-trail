import { setTimeout as sleep } from 'node:timers/promises';
import { describeForLog } from '../intake/errors.js';
import { claimMessage, markDone, recordFailure } from './queue.js';

// Handles saved messages one at a time until it's stopped. `handle(connection, message)` does the real work, inside
// the same transaction that marks the message done. Returns a function that lets the current message finish and then stops.
export function startWorker({ pool, handle, idleMs = 500, databaseDownMs = 2000 }) {
  const stopping = new AbortController();
  const finished = run();

  async function run() {
    while (!stopping.signal.aborted) {
      try {
        const foundOne = await handleNextMessage(pool, handle);
        if (!foundOne) await wait(idleMs);
      } catch (error) {
        console.error(`Worker: trying again in ${databaseDownMs} ms\n${describeForLog(error)}`);
        await wait(databaseDownMs);
      }
    }
  }

  // Stopping ends the wait early, and that isn't an error.
  const wait = (ms) => sleep(ms, undefined, { signal: stopping.signal }).catch(() => {});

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
