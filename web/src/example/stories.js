// Made-up payments in the shapes agreed in docs/api.md, each with its whole story. The list, the story page and the
// unmatched bank lines are all read from these, so they can't disagree. They don't add up to the example summary.
import { formatRupees } from '../lib/money.js';

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;
const REFUND_DUE = 5 * DAY;
const HOW_MANY = 230;
// Far enough apart that the kinds needing a late refund, the last ones in the list, are always old enough.
const APART = 8 * 60 * MINUTE;
const LAST_START = Date.parse('2026-12-29T18:20:00.000Z');
const METHODS = ['upi', 'upi', 'card', 'upi', 'netbanking'];

const PAID = { status: 'paid', order: 'paid', debit: 'reference' };
const FAILED = { status: 'failed', order: 'failed' };

// order: null is an order the shop doesn't have. debit: how the bank line was matched. refunds: status, minutes from
// the start to the request, days until it arrived (null: it didn't). pair: the same order or bank line as its neighbour.
const HARMLESS = [
  { ...PAID },
  { ...FAILED },
  { status: 'created', order: 'pending' },
  { ...PAID, refunds: [['processed', 60, null]], isOnlyRecent: true },
  { ...PAID },
  { ...PAID, refunds: [['processed', 60, 2]] },
  { ...FAILED, debit: 'amount_and_time', refunds: [['processed', 30, 1]] },
  { ...PAID, debit: 'amount_and_time' },
];
const BROKEN = [
  { ...FAILED, debit: 'amount_and_time', problems: ['DEBITED_NOT_CONFIRMED'] },
  { ...PAID, order: 'pending', refunds: [['created', 90, null]], isOnlyRecent: true, problems: ['DEBITED_NOT_CONFIRMED'] },
  { status: 'paid', order: 'paid', problems: ['CONFIRMED_NOT_SETTLED'] },
  { ...PAID, debitExtra: 10000, problems: ['AMOUNT_MISMATCH'] },
  { ...PAID, pair: 'order', problems: ['DOUBLE_DEBIT'] },
  { ...PAID, pair: 'order', isSecond: true, problems: ['DOUBLE_DEBIT'] },
  { status: 'paid', order: 'paid', pair: 'line', problems: ['UNMATCHED'] },
  { status: 'paid', order: 'paid', pair: 'line', isSecond: true, problems: ['UNMATCHED'] },
  { ...PAID, refunds: [['processed', 60, null]], problems: ['REFUND_LATE'] },
  { ...FAILED, debit: 'reference', refunds: [['created', 60, null]], problems: ['DEBITED_NOT_CONFIRMED', 'REFUND_LATE'] },
  { ...FAILED, order: null, debit: 'amount_and_time', problems: ['DEBITED_NOT_CONFIRMED'] },
  {
    ...PAID,
    refunds: Array.from({ length: 12 }, (_, index) => ['failed', 60 + index * 45, null]),
    problems: ['REFUND_LATE'],
  },
];

export function exampleStories(runId, { asOf, matching, moneyAtRiskPaise, payments }) {
  const kinds = moneyAtRiskPaise === 0 ? HARMLESS : [...HARMLESS, ...BROKEN];
  const run = { runId, asOf, matchingState: matching.state, isHuge: runId === 'run_huge01' };
  return Array.from({ length: Math.min(payments.count, HOW_MANY) }, (_, index) => {
    const kind = kinds[index % kinds.length];
    return makeStory(index, index >= kinds.length && kind.isOnlyRecent ? PAID : kind, run);
  });
}

function makeStory(index, kind, run) {
  const first = kind.isSecond ? index - 1 : index;
  const start = LAST_START - first * APART - (index - first) * 3 * MINUTE;
  const amountPaise = run.isHuge ? 1000000000 : 9900 + ((first * 73129) % 900000);
  const number = (of) => String(9000 - of).padStart(run.isHuge ? 32 : 8, '0');
  const orderId = `ord_${number(kind.pair === 'order' ? first : index)}`;
  const paymentId = `pay_${number(index)}`;
  const neighbour = kind.pair && `pay_${number(kind.isSecond ? index - 1 : index + 1)}`;
  const isChecked = run.matchingState === 'done';

  const refunds = (kind.refunds ?? []).map(([status, minutes, days], refundIndex) => {
    const createdAt = start + minutes * MINUTE;
    return {
      refundId: `rfd_${number(index)}${String(refundIndex).padStart(run.isHuge ? 0 : 2, '0')}`.slice(0, 36),
      amountPaise,
      status,
      bankReference: null,
      createdAt: iso(createdAt),
      updatedAt: iso(status === 'created' ? createdAt : createdAt + 20 * MINUTE),
      dueAt: iso(createdAt + REFUND_DUE),
      arrivedAt: isChecked && days !== null ? iso(createdAt + days * DAY) : null,
    };
  });

  const debit = isChecked && kind.debit
    ? { at: iso(start + MINUTE), lineId: `line_${number(index)}`, matchedBy: kind.debit, amountPaise: amountPaise + (kind.debitExtra ?? 0) }
    : null;
  const codes = isChecked ? (kind.problems ?? []) : [];
  const facts = { index, kind, run, start, amountPaise, orderId, paymentId, neighbour, refunds, debit, codes, number };

  return {
    runId: run.runId,
    asOf: run.asOf,
    matchingState: run.matchingState,
    payment: {
      paymentId,
      orderId,
      amountPaise,
      method: METHODS[index % METHODS.length],
      status: kind.status,
      orderStatus: kind.order,
      refundStatus: refunds.at(-1)?.status ?? null,
      problems: codes,
      startedAt: iso(start),
      updatedAt: refunds.at(-1)?.updatedAt ?? iso(start + 2 * MINUTE),
      bankReference: kind.debit === 'amount_and_time' ? null : `6363${String(index).padStart(8, '0')}`,
    },
    problems: codes.map((code) => makeProblem(code, facts)),
    refunds,
    otherPaymentIds: kind.pair === 'order' ? [neighbour] : [],
    events: makeEvents(facts),
    movements: makeMovements(facts),
  };
}

function makeEvents({ kind, start, amountPaise, refunds, debit, codes }) {
  const events = [];
  const add = (source, type, at, more = {}) =>
    events.push({ at, source, type, amountPaise, refundId: null, lineId: null, matchedBy: null, missing: false, ...more });

  if (kind.order) add('shop', 'order.created', iso(start - MINUTE));
  add('payment_company', 'payment.created', iso(start));
  if (debit) add('bank', 'bank.debit', debit.at, debit);
  if (kind.status !== 'created') add('payment_company', `payment.${kind.status}`, iso(start + 2 * MINUTE));
  if (kind.order) add('shop', `order.${kind.order}`, iso(start + 5 * MINUTE));
  for (const { refundId, status, createdAt, updatedAt, arrivedAt } of refunds) {
    add('payment_company', 'refund.created', createdAt, { refundId });
    if (status !== 'created') add('payment_company', `refund.${status}`, updatedAt, { refundId });
    if (arrivedAt) {
      add('bank', 'bank.credit', arrivedAt, { refundId, lineId: refundId.replace('rfd', 'line'), matchedBy: 'amount_and_time' });
    }
  }
  if (codes.includes('DEBITED_NOT_CONFIRMED')) add('shop', 'order.paid', debit.at, { missing: true });
  if (codes.includes('CONFIRMED_NOT_SETTLED')) add('bank', 'bank.debit', iso(start + 2 * MINUTE), { missing: true });
  if (codes.includes('REFUND_LATE')) {
    add('bank', 'bank.credit', refunds.at(-1).dueAt, { missing: true, refundId: refunds.at(-1).refundId });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

function makeMovements({ kind, start, amountPaise, refunds }) {
  const move = (at, cause, refundId, from, to) => ({
    at,
    cause,
    refundId,
    entries: [
      { account: from, amountPaise: -amountPaise },
      { account: to, amountPaise },
    ],
  });
  const movements = [];
  if (kind.status === 'paid') {
    movements.push(move(iso(start + 2 * MINUTE), 'payment.paid', null, 'customer', 'payment_company'));
  }
  for (const { refundId, status, createdAt, updatedAt } of refunds) {
    movements.push(move(createdAt, 'refund.created', refundId, 'payment_company', 'on_the_way_back'));
    if (status === 'processed') movements.push(move(updatedAt, 'refund.processed', refundId, 'on_the_way_back', 'customer'));
    if (status === 'failed') movements.push(move(updatedAt, 'refund.failed', refundId, 'on_the_way_back', 'payment_company'));
  }
  return movements;
}

const LINES = {
  UNMATCHED: (line) => [line],
  DOUBLE_DEBIT: (line) => [line, { ...line, lineId: `${line.lineId}b`, postedAt: iso(Date.parse(line.postedAt) + 3 * MINUTE) }],
};

function makeProblem(code, { index, kind, start, amountPaise, orderId, paymentId, neighbour, refunds, debit, number }) {
  const money = formatRupees(amountPaise);
  const orderSays = kind.order ? `the shop's order says ${kind.order}` : 'the shop has no such order';
  const reasons = {
    DEBITED_NOT_CONFIRMED: `The bank took ${money} from the customer, but ${orderSays}. The money hasn't come back.`,
    CONFIRMED_NOT_SETTLED: `The payment company says ${money} was paid, but the bank never shows it leaving the customer's account.`,
    DOUBLE_DEBIT: `The bank took money twice for one order. ${money} too much was taken, and it hasn't come back.`,
    AMOUNT_MISMATCH: `The order and the payment say ${money}, but the bank took ${formatRupees(debit?.amountPaise ?? 0)}.`,
    REFUND_LATE: `A refund of ${money} is past its due date, and the bank doesn't show it coming back.`,
    UNMATCHED: `The bank took ${money}, and two payments fit it equally well. A person has to decide.`,
  };
  const paymentIds = neighbour ? [paymentId, neighbour].sort() : [paymentId];
  const line = {
    lineId: `line_${number(kind.isSecond ? index - 1 : index)}`,
    direction: 'debit',
    amountPaise,
    bankReference: null,
    postedAt: iso(start + (kind.isSecond ? 4 : 1) * MINUTE),
  };
  return {
    code,
    amountPaise: kind.debitExtra ?? amountPaise,
    reason: reasons[code],
    orderIds: kind.order ? [orderId] : [],
    paymentIds,
    refundIds: code === 'REFUND_LATE' ? [refunds.at(-1).refundId] : [],
    lines: LINES[code]?.(line) ?? [],
  };
}

function iso(time) {
  return new Date(time).toISOString();
}
