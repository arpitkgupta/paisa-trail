// The real worker in a process of its own, frozen at one point of its transaction so the test can kill it there.
// It freezes just before the first query that starts with the text it's given, or, without one, when all the work on the
// message is done but nothing is committed.
import { createPool } from '../../src/database.js';
import { updatePayment } from '../../src/worker/update-payment.js';
import { startWorker } from '../../src/worker/worker.js';
import { testDb } from './database.js';

const [stopBefore] = process.argv.slice(2);

function freeze() {
  process.send('stuck');
  return new Promise(() => {});
}

startWorker({
  pool: createPool(testDb),
  handle: async (connection, message) => {
    const query = (sql, values) => (stopBefore && sql.startsWith(stopBefore) ? freeze() : connection.query(sql, values));
    await updatePayment({ query }, message);
    await freeze();
  },
});
