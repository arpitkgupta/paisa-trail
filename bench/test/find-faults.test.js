// The checks of the crash test, each shown one fault it has to name.
import assert from 'node:assert/strict';
import test from 'node:test';
import { generate } from '../../sim/src/generate.js';
import { expectedBalances, readMessagesIndependently } from '../lib/expected.mjs';
import { compareRuns, findFaults } from '../lib/find-faults.mjs';

const runId = 'run_forthistestonly';
const { data: sent } = generate({ seed: 3, payments: 200 });

// What a server without faults would leave behind.
function perfectRun() {
  const { payments, refunds } = readMessagesIndependently(sent.messages);
  const sides = [...expectedBalances({ payments, refunds })];
  return structuredClone({
    answers: new Map(sent.messages.map((m) => [m.eventId, { accepted: 1, saidNew: 1 }])),
    seen: {
      messages: sent.messages.map((m) => ({ eventId: m.eventId, body: JSON.stringify({ ...m, runId }), state: 'done' })),
      orders: sent.orders,
      bankLines: sent.bankLines,
      payments,
      refunds,
      entries: sides.map(([key, amountPaise], i) => {
        const [paymentId, refundId, account] = key.split(' ');
        return { movementId: Math.floor(i / 2), paymentId, refundId, account, amountPaise };
      }),
    },
  });
}

const kindsAfter = (damage) => {
  const run = perfectRun();
  damage(run);
  return [...new Set(findFaults({ sent, runId, ...run }).map((fault) => fault.split(':')[0]))];
};

test('a perfect run has no faults', () => {
  assert.deepEqual(kindsAfter(() => {}), []);
});

const DAMAGES = [
  ['LOST', ({ seen }) => seen.messages.pop()],
  ['NOT ACCEPTED', ({ answers }) => answers.delete(sent.messages[0].eventId)],
  ['SAVED TWICE', ({ seen }) => seen.messages.push(seen.messages[0])],
  ['SAID NEW TWICE', ({ answers }) => { answers.get(sent.messages[0].eventId).saidNew = 2; }],
  ['NOT HANDLED', ({ seen }) => { seen.messages[5].state = 'parked'; }],
  ['CHANGED', ({ seen }) => { seen.messages[5].body += ' '; }],
  ['WRONG', ({ seen }) => { seen.refunds[0].status = 'failed'; seen.refunds[0].updatedAt = 'later'; }],
  ['MISSING', ({ seen }) => seen.bankLines.pop()],
  ['EXTRA', ({ seen }) => seen.payments.push({ paymentId: 'pay_nobodysent' })],
];
for (const [kind, damage] of DAMAGES) {
  test(`names it: ${kind}`, () => assert.deepEqual(kindsAfter(damage), [kind]));
}

test('names money that is counted twice', () => {
  const twice = ({ seen }) => seen.entries.push(...seen.entries.slice(0, 2).map((side) => ({ ...side, movementId: 9999 })));
  assert.deepEqual(kindsAfter(twice), ['COUNTED TOO MUCH']);
});

test('names a movement that lost one side', () => {
  assert.deepEqual(kindsAfter(({ seen }) => seen.entries.pop()), ['BROKEN MOVEMENT', 'WRONG MONEY']);
});

test('names the part that differs from the run without crashes', () => {
  const { seen: calm } = perfectRun();
  const { seen: crashed } = perfectRun();
  assert.deepEqual(compareRuns(calm, crashed), []);
  crashed.orders[0].status = 'other';
  assert.deepEqual(compareRuns(calm, crashed), ["DIFFERENT: orders aren't the same as without crashes"]);
});
