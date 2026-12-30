import crypto from 'node:crypto';
import { check, readObject, readTime } from './fields.js';

const NORMAL_REFUND_DUE_DAYS = 5;

export function startRunRoute(pool) {
  return async (req, res) => {
    const run = readRun(req.json);
    const runId = `run_${crypto.randomBytes(16).toString('hex')}`;
    await pool.query('INSERT INTO runs (id, label, as_of, refund_due_days) VALUES (?, ?, ?, ?)', [
      runId,
      run.label,
      run.asOf,
      run.refundDueDays,
    ]);
    res.status(201).json({ runId });
  };
}

function readRun(json) {
  const body = readObject(json, 'The body');
  // Spread counts an emoji as one character, like MySQL does; .length counts it as two.
  const length = typeof body.label === 'string' ? [...body.label].length : 0;
  check(length >= 1 && length <= 100, 'label', 'must be text of 1 to 100 characters');
  const asOf = readTime(body, 'asOf');
  const { refundDueDays = NORMAL_REFUND_DUE_DAYS } = body;
  const isDays = Number.isInteger(refundDueDays) && refundDueDays >= 1 && refundDueDays <= 30;
  check(isDays, 'refundDueDays', 'must be a whole number from 1 to 30, or left out');
  return { label: body.label, asOf, refundDueDays };
}
