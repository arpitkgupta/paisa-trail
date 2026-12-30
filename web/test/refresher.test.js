import assert from 'node:assert/strict';
import test from 'node:test';
import { startRefreshing } from '../src/lib/refresher.js';

// Lets the answers that are ready be handled before the test goes on.
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setUp(t, answers, options) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = { loads: 0, answers: [], errors: [], hidden: false };
  const refresher = startRefreshing({
    load: async () => {
      const answer = answers[seen.loads++];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    onAnswer: (answer) => seen.answers.push(answer),
    onError: (error) => seen.errors.push(error.message),
    expectsMore: (waiting) => waiting > 0,
    isHidden: () => seen.hidden,
    everyMs: 5000,
    ...options,
  });
  const pass = async (ms) => {
    t.mock.timers.tick(ms);
    await settle();
  };
  return { seen, refresher, pass };
}

test('it looks again while messages wait, and stops when they are done', async (t) => {
  const { seen, pass } = setUp(t, [20, 5, 0]);
  await settle();
  await pass(4999);
  assert.deepEqual(seen.answers, [20]);
  await pass(1);
  await pass(5000);
  assert.deepEqual(seen.answers, [20, 5, 0]);
  await pass(60000);
  assert.equal(seen.loads, 3);
});

test('a hidden tab asks for nothing, and catches up when it is shown', async (t) => {
  const { seen, refresher, pass } = setUp(t, [20, 5]);
  await settle();
  seen.hidden = true;
  refresher.visibilityChanged();
  await pass(60000);
  assert.equal(seen.loads, 1);
  seen.hidden = false;
  refresher.visibilityChanged();
  await settle();
  assert.deepEqual(seen.answers, [20, 5]);
});

test('a refresh that fails is reported and tried again', async (t) => {
  const { seen, pass } = setUp(t, [20, new Error('down'), 0]);
  await settle();
  await pass(5000);
  assert.deepEqual(seen.errors, ['down']);
  await pass(5000);
  assert.deepEqual(seen.answers, [20, 0]);
});

test('it can stop at the first failure, also when the tab is shown again', async (t) => {
  const { seen, refresher, pass } = setUp(t, [20, new Error('down'), 0], { stopsOnError: true });
  await settle();
  await pass(5000);
  await pass(60000);
  refresher.visibilityChanged();
  await settle();
  assert.deepEqual(seen.errors, ['down']);
  assert.equal(seen.loads, 2);
});

test('nothing is reported after it is stopped', async (t) => {
  const { seen, refresher, pass } = setUp(t, [20, 5]);
  refresher.stop();
  await settle();
  await pass(60000);
  assert.deepEqual(seen.answers, []);
  assert.equal(seen.loads, 1);
});
