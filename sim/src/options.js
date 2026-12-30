import { DAY } from './time.js';

export class OptionsError extends Error {}

// Every payment starts at most this long before asOf.
export const HISTORY_DAYS = 30;

export const DEFAULTS = {
  seed: 42,
  payments: 1000,
  asOf: '2026-12-30T00:00:00.000Z',
  // A placeholder until step 2.B4 settles the real number. It is not quoted from any rule.
  refundDueDays: 5,
};

function checkWhole(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new OptionsError(`${name} must be a whole number from ${min} to ${max}`);
  }
}

// Without the Z, the same text would mean a different moment on a laptop in another time zone.
function readTime(name, text) {
  const time = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(text) ? Date.parse(text) : NaN;
  if (Number.isNaN(time)) throw new OptionsError(`${name} must be a UTC time like ${DEFAULTS.asOf}`);
  return time;
}

export function readOptions(given = {}) {
  const options = { ...DEFAULTS, ...given };
  checkWhole('seed', options.seed, 0, Number.MAX_SAFE_INTEGER);
  checkWhole('payments', options.payments, 1, 100_000);
  checkWhole('refundDueDays', options.refundDueDays, 1, 15);
  const asOfTime = readTime('asOf', options.asOf);
  return {
    ...options,
    asOf: new Date(asOfTime).toISOString(),
    asOfTime,
    refundDueTime: options.refundDueDays * DAY,
  };
}
