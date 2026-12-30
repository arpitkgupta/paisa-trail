// Checks the money records: node server/src/ledger/check.js [--run <id>]
// Prints the ids of what's wrong, never an amount or a message, and ends with exit code 1.
import { parseArgs } from 'node:util';
import { createPool } from '../database.js';
import { loadSettings } from '../settings.js';
import { findMistakes } from './find-mistakes.js';

let pool;
try {
  const { values } = parseArgs({ options: { run: { type: 'string' } } });
  pool = createPool(loadSettings().db);
  const [allRuns] = await pool.query('SELECT id FROM runs ORDER BY created_at, id');
  const runIds = allRuns.map((run) => run.id).filter((id) => values.run === undefined || id === values.run);
  if (values.run !== undefined && runIds.length === 0) throw new Error('No run has this id.');

  let mistakes = 0;
  for (const runId of runIds) mistakes += report(runId, await findMistakes(pool, runId));
  console.log(`Runs checked: ${runIds.length}. Mistakes found: ${mistakes}.`);
  if (mistakes > 0) process.exitCode = 1;
} catch (error) {
  console.error(error.message || error.code);
  process.exitCode = 1;
} finally {
  await pool?.end();
}

function report(runId, { movementIds, wrongTotals, parkedEventIds, outdatedPaymentIds, overRefundedPaymentIds }) {
  for (const id of movementIds) console.log(`${runId}: movement ${id} is broken`);
  for (const { paymentId, refundId } of wrongTotals) {
    console.log(`${runId}: wrong total for ${refundId ? `refund ${refundId} of ` : ''}payment ${paymentId}`);
  }
  for (const id of parkedEventIds) console.log(`${runId}: message ${id} was given up`);
  for (const id of outdatedPaymentIds) console.log(`${runId}: payment ${id} differs from its messages`);
  for (const id of overRefundedPaymentIds) console.log(`${runId}: payment ${id} has more returned than was paid`);
  return [movementIds, wrongTotals, parkedEventIds, outdatedPaymentIds, overRefundedPaymentIds].flat().length;
}
