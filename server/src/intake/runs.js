import crypto from 'node:crypto';
import { check, readObject, readTime } from './fields.js';

export function startRunRoute(pool) {
  return async (req, res) => {
    const run = readRun(req.json);
    const runId = `run_${crypto.randomBytes(16).toString('hex')}`;
    await pool.query('INSERT INTO runs (id, label, as_of) VALUES (?, ?, ?)', [runId, run.label, run.asOf]);
    res.status(201).json({ runId });
  };
}

function readRun(json) {
  const body = readObject(json, 'The body');
  // Spread counts an emoji as one character, like MySQL does; .length counts it as two.
  const length = typeof body.label === 'string' ? [...body.label].length : 0;
  check(length >= 1 && length <= 100, 'label', 'must be text of 1 to 100 characters');
  return { label: body.label, asOf: readTime(body, 'asOf') };
}
