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
  // For each problem, how many to plant as a share of the number of payments: 0.02 of 1,000 payments is 20.
  rates: {
    DEBITED_NOT_CONFIRMED: 0.02,
    CONFIRMED_NOT_SETTLED: 0.01,
    DOUBLE_DEBIT: 0.01,
    AMOUNT_MISMATCH: 0.01,
    REFUND_LATE: 0.01,
    UNMATCHED: 0.005,
  },
  // The same for harmless things that look like a problem.
  lookAlikeRate: 0.05,
};

export const CODES = Object.keys(DEFAULTS.rates);

// Data where all three records agree everywhere.
export const CLEAN = { rates: Object.fromEntries(CODES.map((code) => [code, 0])), lookAlikeRate: 0 };

function checkWhole(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new OptionsError(`${name} must be a whole number from ${min} to ${max}`);
  }
}

export function checkRate(name, value) {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw new OptionsError(`${name} must be a number from 0 to 1`);
  }
}

function readRates(given = {}) {
  const unknown = Object.keys(given).find((code) => !CODES.includes(code));
  if (unknown) throw new OptionsError(`${unknown} isn't a problem code. The codes are ${CODES.join(', ')}`);
  const rates = { ...DEFAULTS.rates, ...given };
  for (const code of CODES) checkRate(`the rate of ${code}`, rates[code]);
  return rates;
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
  checkRate('lookAlikeRate', options.lookAlikeRate);
  const asOfTime = readTime('asOf', options.asOf);
  return {
    ...options,
    rates: readRates(given.rates),
    asOf: new Date(asOfTime).toISOString(),
    asOfTime,
    refundDueTime: options.refundDueDays * DAY,
  };
}
