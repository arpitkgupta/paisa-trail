// Example answers in the shapes agreed in docs/api.md. The normal one is that file's own example.
export const normal = {
  label: 'seed 42',
  asOf: '2026-12-30T00:00:00.000Z',
  createdAt: '2026-12-30T17:05:00.000Z',
  messages: { waiting: 0, done: 2310, parked: 0 },
  payments: {
    count: 1000,
    amountPaise: 187250000,
    byStatus: {
      created: { count: 12, amountPaise: 1890000 },
      failed: { count: 121, amountPaise: 20360000 },
      paid: { count: 867, amountPaise: 165000000 },
    },
  },
  matching: { state: 'done', finishedAt: '2026-12-30T17:05:09.000Z' },
  moneyAtRiskPaise: 7420000,
  problems: [
    { code: 'DEBITED_NOT_CONFIRMED', count: 18, amountPaise: 3310000 },
    { code: 'CONFIRMED_NOT_SETTLED', count: 9, amountPaise: 1640000 },
    { code: 'DOUBLE_DEBIT', count: 5, amountPaise: 890000 },
    { code: 'AMOUNT_MISMATCH', count: 6, amountPaise: 120000 },
    { code: 'REFUND_LATE', count: 7, amountPaise: 1310000 },
    { code: 'UNMATCHED', count: 2, amountPaise: 150000 },
  ],
};

export const notRun = {
  ...normal,
  matching: { state: 'not_run', finishedAt: null },
  moneyAtRiskPaise: null,
  problems: [],
};

const nothing = { count: 0, amountPaise: 0 };
export const empty = {
  ...notRun,
  label: 'seed 7, nothing sent yet',
  messages: { waiting: 0, done: 0, parked: 0 },
  payments: { ...nothing, byStatus: { created: nothing, failed: nothing, paid: nothing } },
};

const clean = {
  ...normal,
  label: 'no problems planted',
  moneyAtRiskPaise: 0,
  problems: normal.problems.map(({ code }) => ({ code, count: 0, amountPaise: 0 })),
};

// Every payment at the largest amount the API accepts, and the longest label.
const huge = {
  ...normal,
  label: 'L'.repeat(100),
  messages: { waiting: 0, done: 98765432, parked: 1234567 },
  payments: {
    count: 9000000,
    amountPaise: 9000000000000000,
    byStatus: {
      created: { count: 1000000, amountPaise: 1000000000000000 },
      failed: { count: 1000000, amountPaise: 1000000000000000 },
      paid: { count: 7000000, amountPaise: 7000000000000000 },
    },
  },
  moneyAtRiskPaise: 6000000000000000,
  problems: normal.problems.map(({ code }) => ({ code, count: 1000000, amountPaise: 1000000000000000 })),
};

// Each look takes some messages off the queue, as the worker would.
let stillWaiting = 1240;
function receiving() {
  stillWaiting = Math.max(0, stillWaiting - 420);
  return { ...notRun, label: 'still receiving', messages: { waiting: stillWaiting, done: 2310 - stillWaiting, parked: 3 } };
}

// The check is asked for, and done after a few looks.
let looksUntilChecked = 4;
function checking() {
  looksUntilChecked -= 1;
  if (looksUntilChecked <= 0) return { ...normal, label: 'checked a moment ago' };
  return { ...notRun, label: 'being checked', matching: { state: 'waiting', finishedAt: null } };
}

export const exampleSummaries = {
  run_example: () => normal,
  run_notchecked: () => notRun,
  run_receiving: receiving,
  run_checking: checking,
  run_nothing: () => empty,
  run_clean1: () => clean,
  run_huge01: () => huge,
};
