import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from '../src/generate.js';
import { CLEAN, CODES, OptionsError } from '../src/options.js';
import { findProblems } from './helpers/find-problems.js';

// One text per problem, with ids in a fixed order, so two lists can be compared whatever order they came in.
function inOneOrder(problems) {
  const sorted = problems.map((problem) => JSON.stringify([
    problem.code, problem.amountPaise,
    [...problem.orderIds].sort(), [...problem.paymentIds].sort(), problem.refundIds, [...problem.lineIds].sort(),
  ]));
  return sorted.sort();
}

function assertAnswersAreInTheData({ data, answers }) {
  const found = findProblems(data, answers.options.refundDueDays);
  assert.deepEqual(inOneOrder(found), inOneOrder(answers.problems));
  for (const code of CODES) {
    assert.equal(answers.counts[code], found.filter((problem) => problem.code === code).length);
  }
}

test('the answers are exactly the problems found by reading the data, over several seeds', () => {
  for (const seed of [1, 2, 3, 42, 2026]) assertAnswersAreInTheData(generate({ seed }));
});

test('many problems at once still match, also with other due days', () => {
  const rates = Object.fromEntries(CODES.map((code) => [code, 0.1]));
  for (const refundDueDays of [1, 5, 15]) {
    assertAnswersAreInTheData(generate({ payments: 1500, rates, lookAlikeRate: 0.2, refundDueDays }));
  }
});

test('each problem can be planted alone, at the rate asked for', () => {
  for (const code of CODES) {
    const simulation = generate({ ...CLEAN, payments: 500, rates: { ...CLEAN.rates, [code]: 0.06 } });
    assertAnswersAreInTheData(simulation);
    assert.deepEqual(simulation.answers.counts, { ...CLEAN.rates, [code]: 30 });
  }
});

test('clean data has no problems', () => {
  const simulation = generate({ ...CLEAN, payments: 1000 });
  assertAnswersAreInTheData(simulation);
  assert.deepEqual(simulation.answers.problems, []);
});

test('an order has at most one problem', () => {
  const { problems } = generate({ payments: 2000 }).answers;
  const orderIds = problems.flatMap((problem) => problem.orderIds);
  assert.equal(new Set(orderIds).size, orderIds.length);
});

test('look-alikes are in the data and are not problems', () => {
  const simulation = generate({ ...CLEAN, payments: 200, lookAlikeRate: 0.8 });
  assert.deepEqual(findProblems(simulation.data, 5), []);

  const { run, orders, messages, bankLines } = simulation.data;
  const day = 86_400_000;
  const credits = new Map(bankLines.filter((l) => l.direction === 'credit').map((l) => [l.bankReference, l]));
  const refunds = messages.filter((m) => m.type === 'refund.created').map((created) => {
    const processed = messages.find((m) => m.type === 'refund.processed' && m.refund.refundId === created.refund.refundId);
    return { ...created, credit: credits.get(processed?.refund.bankReference) };
  });
  const notDue = refunds.filter((r) => !r.credit);
  assert.ok(notDue.length > 10);
  assert.ok(notDue.every((r) => Date.parse(run.asOf) - Date.parse(r.occurredAt) < 5 * day));
  assert.ok(refunds.some((r) => r.credit && Date.parse(r.credit.postedAt) - Date.parse(r.occurredAt) > 5 * day));
  assert.ok(refunds.some((r) => r.refund.amountPaise < r.payment.amountPaise));
  const failedOrders = new Set(orders.filter((o) => o.status === 'failed').map((o) => o.orderId));
  assert.ok(refunds.some((r) => r.credit && failedOrders.has(r.payment.orderId)));
  assert.ok(messages.some((m) => m.type === 'payment.paid' && m.payment.bankReference === null));
});

test('the data does not carry the answers', () => {
  const { data } = generate();
  assert.deepEqual(Object.keys(data), ['run', 'orders', 'messages', 'bankLines']);
  assert.ok(CODES.every((code) => !JSON.stringify(data).includes(code)));
});

test('rates that make no sense are refused', () => {
  assert.throws(() => generate({ rates: { DOUBLE_DEBITS: 0.1 } }), /DOUBLE_DEBITS isn't a problem code/);
  assert.throws(() => generate({ rates: { DOUBLE_DEBIT: 2 } }), OptionsError);
  assert.throws(() => generate({ rates: { DOUBLE_DEBIT: 0.9 } }), /the rates need/);
});
