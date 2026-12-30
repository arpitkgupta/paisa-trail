import { check } from './fields.js';

const MAX_RECORDS = 500;

// Reads body[name], a list of 1 to 500 records. `readOne` gets each record and the path that names it in an error.
export function readBatch(body, name, readOne) {
  const count = Array.isArray(body[name]) ? body[name].length : 0;
  check(count >= 1 && count <= MAX_RECORDS, name, `must be a list of 1 to ${MAX_RECORDS} ${name}`);
  return body[name].map((value, i) => readOne(value, `${name}[${i}]`));
}

// Two batches with the same records then lock them in the same order and can't deadlock.
// Records with the same id stay in the order they came.
export function sortById(records, idField) {
  return records.toSorted((a, b) => (a[idField] < b[idField] ? -1 : a[idField] > b[idField] ? 1 : 0));
}
