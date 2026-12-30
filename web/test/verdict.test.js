import assert from 'node:assert/strict';
import test from 'node:test';
import { readVerdicts } from '../src/payment/verdict.js';

const debit = { type: 'bank.debit', amountPaise: 49900, missing: false };
const credit = { type: 'bank.credit', amountPaise: 49900, missing: false };
const refund = {
  refundId: 'rfd_Ha20cVn7',
  amountPaise: 49900,
  status: 'created',
  createdAt: '2026-12-28T10:00:00.000Z',
  dueAt: '2027-01-02T10:00:00.000Z',
  arrivedAt: null,
};

const verdict = ({ status = 'paid', orderStatus = 'paid', ...story } = {}) =>
  readVerdicts({
    asOf: '2026-12-30T00:00:00.000Z',
    matchingState: 'done',
    problems: [],
    refunds: [],
    otherPaymentIds: [],
    events: [debit],
    ...story,
    payment: { amountPaise: 49900, status, orderStatus },
  });

test('every problem is told with its own reason', () => {
  const problems = [
    { code: 'DEBITED_NOT_CONFIRMED', reason: 'First reason.' },
    { code: 'REFUND_LATE', reason: 'Second reason.' },
  ];
  assert.deepEqual(verdict({ problems }).map(({ text }) => text), ['First reason.', 'Second reason.']);
});

test('an unchecked payment is never called fine, and nothing is said about where its money is', () => {
  const [notRun] = verdict({ matchingState: 'not_run', events: [] });
  assert.equal(notRun.title, 'Not checked yet');
  assert.match(notRun.text, /can't say where the money is/);
  assert.equal(verdict({ matchingState: 'waiting', events: [] })[0].title, 'Checking now');
});

test('without a problem, it says where the money is now', () => {
  const cases = [
    [{}, /₹499\.00 from the customer.*with the payment company/],
    [{ refunds: [refund] }, /₹499\.00 is due back.*2 Jan 2027, 3:30 pm IST/],
    [{ refunds: [{ ...refund, status: 'failed' }] }, /refund was requested, but it failed/],
    [{ events: [debit, credit] }, /^The payment was refunded.*back in the customer's account/],
    [{ events: [debit, { ...credit, amountPaise: 10000 }] }, /₹100\.00 of it was refunded/],
    [{ status: 'failed', orderStatus: 'failed', events: [] }, /no money left/],
    [{ status: 'failed', orderStatus: 'failed', events: [debit, credit] }, /failed after the bank took ₹499\.00.*back/],
    [{ status: 'failed', events: [], otherPaymentIds: ['pay_Lm20aQe7'] }, /paid with another try/],
  ];
  for (const [story, words] of cases) assert.match(verdict(story)[0].text, words);
});

test('when the records do not show why it is fine, it says so instead of guessing', () => {
  for (const story of [{ events: [] }, { orderStatus: 'failed' }, { status: 'failed' }]) {
    assert.match(verdict(story)[0].text, /may have changed since/);
    assert.equal(verdict(story)[0].tone, 'open');
  }
});
