import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRupees } from '../src/lib/money.js';

test('paise become rupees with Indian grouping', () => {
  const cases = [
    [0, '₹0.00'],
    [1, '₹0.01'],
    [99, '₹0.99'],
    [49900, '₹499.00'],
    [100000, '₹1,000.00'],
    [18725000, '₹1,87,250.00'],
    [1000000000, '₹1,00,00,000.00'],
    [-49905, '-₹499.05'],
  ];
  for (const [paise, text] of cases) assert.equal(formatRupees(paise), text);
});

test('the largest number JavaScript holds exactly still shows every paisa', () => {
  assert.equal(formatRupees(Number.MAX_SAFE_INTEGER), '₹9,00,71,99,25,47,409.91');
});

test('anything that is not a whole number of paise is refused, not rounded', () => {
  for (const wrong of [499.5, '49900', null, undefined, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => formatRupees(wrong), TypeError);
  }
});
