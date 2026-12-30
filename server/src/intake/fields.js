import { invalidMessage } from './errors.js';

export const MAX_AMOUNT_PAISE = 1_000_000_000;

// MySQL's DATETIME starts at the year 1000.
const TIME = /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/;

export const isId = (value, prefix) =>
  typeof value === 'string' && value.startsWith(prefix) && /^[A-Za-z0-9]{6,32}$/.test(value.slice(prefix.length));

export function isTime(value) {
  if (typeof value !== 'string' || !TIME.test(value)) return false;
  const time = new Date(value);
  // JavaScript turns 30 February into 2 March. Then the date it gives back isn't the one we got.
  return !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 19) === value.slice(0, 19);
}

// Each reader below returns the field's value, or refuses the message and names the field.
// The value itself is never in the error.
// `path` is where the object sits in the body, like "payment.", so the name can be found.

export function readId(object, field, prefix, path = '') {
  check(isId(object[field], prefix), path + field, `must be "${prefix}" and then 6 to 32 letters or digits`);
  return object[field];
}

export function readTime(object, field, path = '') {
  check(isTime(object[field]), path + field, 'must be a UTC time like 2026-12-30T17:05:00.000Z');
  return new Date(object[field]);
}

export function readAmount(object, field, path = '') {
  const value = object[field];
  const ok = Number.isInteger(value) && value >= 1 && value <= MAX_AMOUNT_PAISE;
  check(ok, path + field, `must be a whole number of paise from 1 to ${MAX_AMOUNT_PAISE}`);
  return value;
}

export function readChoice(object, field, choices, path = '') {
  check(choices.includes(object[field]), path + field, `must be one of: ${choices.join(', ')}`);
  return object[field];
}

export function readBankReference(object, path) {
  const value = object.bankReference;
  const ok = value === null || (typeof value === 'string' && /^\d{12}$/.test(value));
  check(ok, `${path}bankReference`, 'must be 12 digits as text, or null');
  return value;
}

export function readObject(value, name) {
  check(typeof value === 'object' && value !== null && !Array.isArray(value), name, 'must be an object');
  return value;
}

export function check(ok, name, rule) {
  if (!ok) throw invalidMessage(`${name} ${rule}.`);
}
