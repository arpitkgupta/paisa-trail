import { readBatch, sortById } from './batch.js';
import { runNotFound } from './errors.js';
import { readAmount, readBankReference, readChoice, readId, readObject, readTime } from './fields.js';

export function saveBankLinesRoute(pool) {
  return async (req, res) => {
    const body = readObject(req.json, 'The body');
    const runId = readId(body, 'runId', 'run_');
    const lines = readBatch(body, 'lines', readLine);
    await saveLines(pool, runId, lines);
    res.json({ received: lines.length });
  };
}

function readLine(value, name) {
  const line = readObject(value, name);
  const path = `${name}.`;
  return {
    lineId: readId(line, 'lineId', 'line_', path),
    direction: readChoice(line, 'direction', ['debit', 'credit'], path),
    amountPaise: readAmount(line, 'amountPaise', path),
    bankReference: readBankReference(line, path),
    postedAt: readTime(line, 'postedAt', path),
  };
}

// One statement, so the whole batch is saved or none of it. A line we already have is "updated" to what it was.
// INSERT IGNORE would do that too, but it also hides real errors, like a run that doesn't exist.
async function saveLines(pool, runId, lines) {
  const rows = sortById(lines, 'lineId').map((line) => [
    runId,
    line.lineId,
    line.direction,
    line.amountPaise,
    line.bankReference,
    line.postedAt,
  ]);
  try {
    await pool.query(
      `INSERT INTO bank_lines (run_id, line_id, direction, amount_paise, bank_reference, posted_at)
       VALUES ?
       ON DUPLICATE KEY UPDATE line_id = bank_lines.line_id`,
      [rows],
    );
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') throw runNotFound();
    throw error;
  }
}
