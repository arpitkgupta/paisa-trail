import { ApiError } from '../intake/errors.js';
import { PROBLEM_CODES } from '../matching/codes.js';

// Reads what a visitor typed after the "?" in the address. Anything wrong is refused and named.

const NORMAL_LIMIT = 50;
const MAX_LIMIT = 100;

const invalidQuery = (message) => new ApiError(400, 'INVALID_QUERY', message);

// An empty value is the same as leaving it out. A name given twice arrives as a list.
export function readText(query, name) {
  const value = query[name];
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string') throw invalidQuery(`${name} can be given only once.`);
  return value;
}

export function readChoice(query, name, choices) {
  const value = readText(query, name);
  if (value !== null && !choices.includes(value)) {
    throw invalidQuery(`${name} must be one of: ${choices.join(', ')}.`);
  }
  return value;
}

export const readProblemCode = (query, name) => readChoice(query, name, PROBLEM_CODES);

export function readLimit(query) {
  const limit = readText(query, 'limit');
  if (limit === null) return NORMAL_LIMIT;
  const isLimit = /^\d{1,3}$/.test(limit) && Number(limit) >= 1 && Number(limit) <= MAX_LIMIT;
  if (!isLimit) throw invalidQuery(`limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  return Number(limit);
}

// A cursor says what the page before ended with. The next page starts right after that, so rows that were added in the
// meantime can't push others onto two pages, as they would with page numbers.
export const makeCursor = (position) => Buffer.from(JSON.stringify(position)).toString('base64url');

// `readPosition` gets what makeCursor was given, and returns null when that isn't right.
export function readCursor(query, readPosition) {
  const text = readText(query, 'cursor');
  if (text === null) return null;
  let position = null;
  try {
    position = readPosition(JSON.parse(Buffer.from(text, 'base64url').toString()) ?? {});
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (position === null) throw invalidQuery('cursor must be the nextCursor of the page before.');
  return position;
}
