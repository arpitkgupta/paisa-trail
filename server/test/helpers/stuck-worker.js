// A real worker in a process of its own. It takes a message, writes something, and never finishes,
// so the test can kill it in the middle of its transaction.
import { createPool } from '../../src/database.js';
import { startWorker } from '../../src/worker/worker.js';
import { testDb } from './database.js';

startWorker({
  pool: createPool(testDb),
  handle: async (connection, message) => {
    await connection.query('INSERT INTO handled (message_id, worker) VALUES (?, ?)', [message.id, 'stuck']);
    process.send(message.id);
    await new Promise(() => {});
  },
});
