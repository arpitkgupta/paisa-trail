import assert from 'node:assert/strict';
import test from 'node:test';
import { sortIntoPiles, spread } from '../src/demo/coins.js';

test('every problem gets one place in its pile, whatever its payments are', () => {
  const problems = [
    { code: 'DEBITED_NOT_CONFIRMED', paymentIds: ['pay_one'] },
    { code: 'REFUND_LATE', paymentIds: ['pay_one'] },
    { code: 'DOUBLE_DEBIT', paymentIds: ['pay_two', 'pay_three'] },
    { code: 'UNMATCHED', paymentIds: ['pay_four', 'pay_five'] },
    { code: 'UNMATCHED', paymentIds: [] },
  ];
  const { payments, extras } = sortIntoPiles(problems);
  const places = new Set([...payments, ...extras].map(({ code, place }) => `${code} ${place}`));
  assert.equal(places.size, problems.length);
  // Both payments of an order charged twice land on one mark.
  assert.equal(payments.filter(({ code }) => code === 'DOUBLE_DEBIT').length, 2);
  // A payment's second problem, and bank entries, aren't coins from the field.
  assert.deepEqual(extras.map(({ code }) => code), ['REFUND_LATE', 'UNMATCHED', 'UNMATCHED']);
});

test('the coins that stay are different ones, all among those that arrived', () => {
  for (const [count, arrived] of [[0, 1000], [70, 1000], [400, 990], [5, 5]]) {
    const places = spread(count, arrived);
    assert.equal(new Set(places).size, count);
    assert.ok(places.every((index) => index >= 0 && index < arrived));
  }
});
