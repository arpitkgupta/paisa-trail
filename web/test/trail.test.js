import assert from 'node:assert/strict';
import test from 'node:test';
import { readTrail } from '../src/payment/trail.js';

const event = (source, type, missing = false) => ({ source, type, missing, at: '2026-12-28T09:14:00.000Z', refundId: null });
const story = (events, refunds = []) => ({ events, refunds, asOf: '2026-12-30T00:00:00.000Z', matchingState: 'done' });

test('the line ends before a missing step, and starts again after it', () => {
  const steps = readTrail(
    story([event('shop', 'order.created'), event('bank', 'bank.debit'), event('shop', 'order.paid', true), event('shop', 'order.failed')]),
  );
  assert.deepEqual(steps.map(({ isJoined }) => isJoined), [false, true, false, false]);
  assert.deepEqual(steps.map(({ goesOn }) => goesOn), [true, false, false, false]);
  assert.deepEqual(steps.map(({ isBroken }) => isBroken), [false, true, false, false]);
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
  assert.equal(steps[0].isBroken, false);

  const arrived = { ...refund, arrivedAt: '2026-12-29T09:00:00.000Z' };
  const credit = { ...event('bank', 'bank.credit'), refundId: refund.refundId, amountPaise: refund.amountPaise };
  assert.deepEqual(readTrail(story([credit], [arrived])).map(({ isExpected }) => isExpected), [undefined]);

  const failed = { ...refund, refundId: 'rfd_Aa20cVn7', status: 'failed', createdAt: '2026-12-28T09:30:00.000Z' };
  const twoTries = readTrail(story([event('payment_company', 'refund.failed')], [failed, refund]));
  assert.deepEqual(twoTries.slice(1).map(({ refundId }) => refundId), [refund.refundId]);

  const late = { ...refund, dueAt: '2026-12-29T10:00:00.000Z' };
  assert.equal(readTrail(story([event('payment_company', 'refund.created')], [late])).length, 1);
});
