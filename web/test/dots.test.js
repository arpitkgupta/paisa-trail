import assert from 'node:assert/strict';
import test from 'node:test';
import { countForPicture, DOTS, lookOfDots } from '../src/demo/dots.js';

test('a payment with two problems is one dot, and a bank line is none', () => {
  const problems = [
    { code: 'DEBITED_NOT_CONFIRMED', paymentIds: ['pay_one'] },
    { code: 'REFUND_LATE', paymentIds: ['pay_one'] },
    { code: 'DOUBLE_DEBIT', paymentIds: ['pay_two', 'pay_three'] },
    { code: 'UNMATCHED', paymentIds: ['pay_four', 'pay_five'] },
    { code: 'UNMATCHED', paymentIds: [] },
  ];
  assert.deepEqual(countForPicture(problems), { payments: 3, bankLines: 2 });
});

test('there are exactly as many squares as payments with a problem, all among those that arrived', () => {
  for (const [arrived, withProblem] of [[1000, 0], [1000, 61], [990, 400], [5, 5]]) {
    const looks = lookOfDots(arrived, withProblem);
    const squares = looks.flatMap(({ square }, index) => (square ? [index] : []));
    assert.equal(looks.length, DOTS);
    assert.equal(squares.length, withProblem);
    assert.ok(squares.every((index) => index < arrived));
  }
});

test('before the check is done no dot is a problem', () => {
  assert.equal(lookOfDots(1000, null).filter(({ square }) => square).length, 0);
});
