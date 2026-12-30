import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from '../src/generate.js';
import { CODES } from '../src/options.js';
import { score } from '../src/score.js';

const { problems } = generate({ payments: 500 }).answers;
const total = (result, name) => CODES.reduce((sum, code) => sum + result[code][name], 0);

test('the answers themselves score full marks, in any order', () => {
  const { result, mistakes } = score(problems, problems.toReversed());
  assert.equal(total(result, 'found'), problems.length);
  assert.deepEqual(mistakes, []);
});

test('a missed problem, a false alarm, a repeat and a wrong amount are each counted', () => {
  const [missed, wrong, ...rest] = problems;
  const invented = { ...missed, orderIds: ['ord_Invented1'], refundIds: ['rfd_Invented1'], lineIds: ['line_Invented1'] };
  const reported = [invented, { ...wrong, amountPaise: wrong.amountPaise + 1 }, ...rest, rest[0]];
  const { result, mistakes } = score(problems, reported);

  assert.equal(total(result, 'missed'), 1);
  assert.equal(total(result, 'falseAlarms'), 2);
  assert.equal(total(result, 'wrongDetails'), 1);
  assert.equal(total(result, 'found'), problems.length - 1);
  assert.equal(mistakes.length, 4);
});
