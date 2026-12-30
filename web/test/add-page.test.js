import assert from 'node:assert/strict';
import test from 'node:test';
import { addPage } from '../src/payments/addPage.js';

const payment = (paymentId, status = 'created') => ({ paymentId, status });

test('the next page goes after the ones already shown', () => {
  assert.deepEqual(addPage([payment('pay_3'), payment('pay_2')], [payment('pay_1')]).map((p) => p.paymentId), [
    'pay_3',
    'pay_2',
    'pay_1',
  ]);
});

test('a payment that comes back on a later page is shown once, with its newer status', () => {
  const list = addPage([payment('pay_3'), payment('pay_2')], [payment('pay_2', 'paid'), payment('pay_1')]);
  assert.deepEqual(list, [payment('pay_3'), payment('pay_2', 'paid'), payment('pay_1')]);
});
