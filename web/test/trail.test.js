import assert from 'node:assert/strict';
import test from 'node:test';
import { readTrail } from '../src/payment/trail.js';

const event = (source, type, missing = false) => ({ source, type, missing, at: '2026-12-28T09:14:00.000Z', refundId: null });
const story = (events, refunds = []) => ({ events, refunds, asOf: '2026-12-30T00:00:00.000Z', matchingState: 'done' });

test('an order charged twice is told once, with the steps of both payments in order', () => {
  const at = (minute) => `2026-12-28T09:${minute}:00.000Z`;
  const order = { ...event('shop', 'order.created'), at: at('14') };
  const first = story([order, { ...event('bank', 'bank.debit'), at: at('15') }]);
  const second = story([order, { ...event('bank', 'bank.debit'), at: at('17') }, { ...event('payment_company', 'payment.paid'), at: at('16') }]);
  assert.deepEqual(readTrail(first, [second]).map((step) => step.at), [at('14'), at('15'), at('16'), at('17')]);
});

test('a refund that is still on time comes last, and is not called missing', () => {
  const refund = {
    refundId: 'rfd_Ha20cVn7',
    amountPaise: 49900,
    status: 'created',
    createdAt: '2026-12-28T10:00:00.000Z',
    dueAt: '2027-01-02T10:00:00.000Z',
    arrivedAt: null,
  };
  const steps = readTrail(story([event('payment_company', 'refund.created')], [refund]));
  const last = steps.at(-1);
  assert.deepEqual([last.isExpected, last.missing, last.at], [true, false, refund.dueAt]);

  const arrived = { ...refund, arrivedAt: '2026-12-29T09:00:00.000Z' };
  const credit = { ...event('bank', 'bank.credit'), refundId: refund.refundId, amountPaise: refund.amountPaise };
  assert.deepEqual(readTrail(story([credit], [arrived])).map(({ isExpected }) => isExpected), [undefined]);

  const failed = { ...refund, refundId: 'rfd_Aa20cVn7', status: 'failed', createdAt: '2026-12-28T09:30:00.000Z' };
  const twoTries = readTrail(story([event('payment_company', 'refund.failed')], [failed, refund]));
  assert.deepEqual(twoTries.slice(1).map(({ refundId }) => refundId), [refund.refundId]);

  const late = { ...refund, dueAt: '2026-12-29T10:00:00.000Z' };
  assert.equal(readTrail(story([event('payment_company', 'refund.created')], [late])).length, 1);
});
