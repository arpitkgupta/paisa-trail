// The rules under "Matching" and "The six problems" in docs/api.md, one example at a time. No database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchLines } from '../src/matching/match-lines.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// Short names keep the examples readable: payment('a') is pay_a, for order ord_a.
const at = (ms) => new Date(START + ms);
const payment = (name, changes = {}) => ({
  paymentId: `pay_${name}`,
  orderId: `ord_${name}`,
  amountPaise: 49900,
  bankReference: null,
  status: 'paid',
  startedAt: at(0),
  ...changes,
});
const refund = (name, paymentName, changes = {}) => ({
  refundId: `rfd_${name}`,
  paymentId: `pay_${paymentName}`,
  amountPaise: 49900,
  bankReference: null,
  status: 'processed',
  createdAt: at(HOUR),
  ...changes,
});
const debit = (name, changes = {}) => ({
  lineId: `line_${name}`,
  direction: 'debit',
  amountPaise: 49900,
  bankReference: null,
  postedAt: at(MINUTE),
  ...changes,
});
const credit = (name, changes = {}) => debit(name, { direction: 'credit', postedAt: at(2 * HOUR), ...changes });

// What matchLines decided, as text: "line_1 is pay_a by reference" or "line_1 could be pay_a, pay_b".
function decisions({ payments = [], refunds = [], lines = [] }) {
  const { matches, unmatched } = matchLines({ payments, refunds, lines });
  const nameOf = (owner) => (owner.refund ? `${owner.refund.refundId} of ${owner.payment.paymentId}` : owner.payment.paymentId);
  return [
    ...matches.map((match) => `${match.line.lineId} is ${nameOf(match)} by ${match.matchedBy}`),
    ...unmatched.map(({ line, fits }) => `${line.lineId} could be ${fits.map(nameOf).sort().join(', ') || 'nothing'}`),
  ].sort();
}

test('a line with the reference of one payment is that payment, whatever its amount and time', () => {
  const payments = [
    payment('a', { bankReference: '111111111111' }),
    payment('b', { bankReference: '222222222222' }),
  ];
  const lines = [
    debit('1', { bankReference: '222222222222', amountPaise: 1, postedAt: at(-100 * HOUR) }),
    debit('2', { bankReference: '111111111111' }),
    // The bank took the money for "a" twice.
    debit('3', { bankReference: '111111111111' }),
  ];
  assert.deepEqual(decisions({ payments, lines }), [
    'line_1 is pay_b by reference',
    'line_2 is pay_a by reference',
    'line_3 is pay_a by reference',
  ]);
});

test('a reference that two payments have decides nothing, even when the amount fits only one', () => {
  const payments = [
    payment('a', { bankReference: '111111111111' }),
    payment('b', { bankReference: '111111111111', amountPaise: 100 }),
  ];
  const lines = [debit('1', { bankReference: '111111111111' })];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 could be pay_a, pay_b']);
});

test('a debit is compared with payments and a credit with refunds', () => {
  const bankReference = '111111111111';
  const records = { payments: [payment('a', { bankReference })], refunds: [refund('r', 'a', { bankReference })] };
  const lines = [debit('1', { bankReference }), credit('2', { bankReference })];
  assert.deepEqual(decisions({ ...records, lines }), [
    'line_1 is pay_a by reference',
    'line_2 is rfd_r of pay_a by reference',
  ]);
});

test('without a reference, the amount and the time decide when only one payment and one line fit', () => {
  const payments = [payment('a'), payment('b', { amountPaise: 100 })];
  assert.deepEqual(decisions({ payments, lines: [debit('1')] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments, lines: [debit('1', { amountPaise: 49901 })] }), ['line_1 could be nothing']);
});

test('one reference is enough to compare by amount, but two different ones are two payments', () => {
  const known = payment('a', { bankReference: '111111111111' });
  const lineWithOther = debit('1', { bankReference: '999999999999' });
  assert.deepEqual(decisions({ payments: [known], lines: [debit('1')] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments: [payment('a')], lines: [lineWithOther] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments: [known], lines: [lineWithOther] }), ['line_1 could be nothing']);
});

test('a debit fits from 5 minutes before the payment started until 24 hours after', () => {
  const decide = (ms) => decisions({ payments: [payment('a')], lines: [debit('1', { postedAt: at(ms) })] });
  const itFits = ['line_1 is pay_a by amount_and_time'];
  const itDoesNot = ['line_1 could be nothing'];
  assert.deepEqual(decide(-5 * MINUTE - 1), itDoesNot);
  assert.deepEqual(decide(-5 * MINUTE), itFits);
  assert.deepEqual(decide(24 * HOUR), itFits);
  assert.deepEqual(decide(24 * HOUR + 1), itDoesNot);
});

test('a credit fits any time after its refund was asked for, not at that moment or before', () => {
  const decide = (ms) =>
    decisions({
      payments: [payment('a')],
      refunds: [refund('r', 'a', { createdAt: at(0) })],
      lines: [credit('1', { postedAt: at(ms) })],
    });
  assert.deepEqual(decide(0), ['line_1 could be nothing']);
  assert.deepEqual(decide(1), ['line_1 is rfd_r of pay_a by amount_and_time']);
  assert.deepEqual(decide(1000 * HOUR), ['line_1 is rfd_r of pay_a by amount_and_time']);
});

test('a line that fits two payments stays unmatched and names both', () => {
  const payments = [payment('a'), payment('b', { startedAt: at(30 * SECOND) })];
  assert.deepEqual(decisions({ payments, lines: [debit('1')] }), ['line_1 could be pay_a, pay_b']);
});

test('two lines that fit one payment both stay unmatched', () => {
  const lines = [debit('1'), debit('2')];
  assert.deepEqual(decisions({ payments: [payment('a')], lines }), ['line_1 could be pay_a', 'line_2 could be pay_a']);
});

test('a line with one choice is not matched when that payment also fits another line', () => {
  // Line 1 fits only a. Line 2 fits a and b. Giving line 1 to a would be sensible, and still a guess.
  const payments = [payment('a'), payment('b', { startedAt: at(20 * HOUR) })];
  const lines = [debit('1'), debit('2', { postedAt: at(21 * HOUR) })];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 could be pay_a', 'line_2 could be pay_a, pay_b']);
});

test('a payment that has its line by reference is no longer a choice for the others', () => {
  const payments = [payment('a', { bankReference: '111111111111' }), payment('b')];
  const lines = [debit('1', { bankReference: '111111111111' }), debit('2')];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 is pay_a by reference', 'line_2 is pay_b by amount_and_time']);
});

test('two payments that name the same refund id are kept apart', () => {
  const payments = [payment('a'), payment('b')];
  const refunds = [refund('r', 'a'), refund('r', 'b', { bankReference: '111111111111', amountPaise: 100 })];
  const lines = [credit('1'), credit('2', { bankReference: '111111111111', amountPaise: 100 })];
  assert.deepEqual(decisions({ payments, refunds, lines }), [
    'line_1 is rfd_r of pay_a by amount_and_time',
    'line_2 is rfd_r of pay_b by reference',
  ]);
});
