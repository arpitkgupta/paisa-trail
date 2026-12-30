import assert from 'node:assert/strict';
import test from 'node:test';
import { refundTiming } from '../src/payment/refund-timing.js';

const refund = {
  refundId: 'rfd_Ha20cVn7',
  amountPaise: 49900,
  status: 'processed',
  createdAt: '2026-12-25T10:00:00.000Z',
  dueAt: '2026-12-30T10:00:00.000Z',
  arrivedAt: null,
};
const timing = (changes, { asOf = '2026-12-29T00:00:00.000Z', matchingState = 'done', others = [], back = 49900 } = {}) => {
  const asked = { ...refund, ...changes };
  const events = [{ type: 'bank.credit', refundId: refund.refundId, amountPaise: back, missing: false }];
  return refundTiming(asked, { refunds: [asked, ...others], events, asOf, matchingState });
};

test('a refund is late only after its due moment, judged at the clock of the run', () => {
  assert.equal(timing({}, { asOf: '2026-12-30T10:00:00.000Z' }), 'on_time');
  assert.equal(timing({}, { asOf: '2026-12-30T10:00:00.001Z' }), 'late');
  assert.equal(timing({ status: 'failed' }, { asOf: '2026-12-31T00:00:00.000Z' }), 'late');
});

test('a refund that arrived is judged by when it arrived', () => {
  const asOf = '2027-01-15T00:00:00.000Z';
  assert.equal(timing({ arrivedAt: refund.dueAt }, { asOf }), 'arrived');
  assert.equal(timing({ arrivedAt: '2026-12-30T10:00:01.000Z' }, { asOf }), 'arrived_late');
});

test('a refund that came back only in part is not called arrived', () => {
  assert.equal(timing({ arrivedAt: '2026-12-27T10:00:00.000Z' }, { back: 40000 }), 'arrived_in_part');
});

test('before the bank was compared, a refund past its date is not called late', () => {
  const asOf = '2027-01-15T00:00:00.000Z';
  assert.equal(timing({}, { asOf, matchingState: 'not_run' }), 'not_checked');
  assert.equal(timing({}, { asOf, matchingState: 'waiting' }), 'not_checked');
});

test('a failed refund stops counting only when a newer one exists', () => {
  const older = { ...refund, refundId: 'rfd_older1', createdAt: '2026-12-24T10:00:00.000Z' };
  const newer = { ...refund, refundId: 'rfd_newer1', createdAt: '2026-12-26T10:00:00.000Z' };
  assert.equal(timing({ status: 'failed' }, { others: [older] }), 'failed');
  assert.equal(timing({ status: 'failed' }, { others: [newer] }), 'replaced');
});
