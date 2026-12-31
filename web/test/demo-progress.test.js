import assert from 'node:assert/strict';
import test from 'node:test';
import { describeProgress, readSteps } from '../src/demo/progress.js';

const running = { state: 'running', planted: 65, score: null };
const done = { state: 'done', planted: 65, score: { found: 65, missed: 0, falseAlarms: 0 } };

function summaryWith(matching, waiting, handled, count = 1000) {
  return { messages: { waiting, done: handled, parked: 0 }, matching: { state: matching }, payments: { count } };
}

const look = (run, summary) => {
  const steps = readSteps(run, summary);
  return { steps, states: steps.map(({ state }) => state).join(' '), says: describeProgress(run, steps) };
};

test('a run goes through the three steps one at a time', () => {
  const moments = [
    [{ ...running, planted: null }, summaryWith('not_run', 0, 0, 0), 'now later later'],
    // The queue is empty for a moment, but more is still to be sent.
    [running, summaryWith('not_run', 0, 900), 'now later later'],
    // Everything is sent and the check is asked for, but it can't start yet.
    [running, summaryWith('waiting', 300, 2010), 'now later later'],
    [running, summaryWith('waiting', 0, 2310), 'done now later'],
    [running, summaryWith('done', 0, 2310), 'done done now'],
    [done, summaryWith('done', 0, 2310), 'done done done'],
  ];
  for (const [run, summary, expected] of moments) assert.equal(look(run, summary).states, expected);
});

test('when every payment is there but messages are not, the page says what it waits for', () => {
  const [arriving] = look(running, summaryWith('not_run', 200, 900, 420)).steps;
  assert.equal(arriving.name, '420 of 1,000 payments have arrived');
  const [waiting] = look(running, summaryWith('waiting', 300, 2010)).steps;
  assert.equal(waiting.name, 'All 1,000 payments have arrived');
  assert.match(waiting.detail, /still sending/);
});

test('what a screen reader hears stays the same while only the numbers move', () => {
  const early = look(running, summaryWith('not_run', 200, 100, 80)).says;
  const later = look(running, summaryWith('not_run', 400, 1500, 900)).says;
  assert.equal(early, later);
  assert.equal(early, 'Step 1 of 3: the payments are arriving.');
});

test('a failed run shows where it stopped', () => {
  const { states, says } = look({ ...running, state: 'failed' }, summaryWith('not_run', 300, 900));
  assert.equal(states, 'stopped never never');
  assert.equal(says, 'This run stopped before it was finished.');
});

test('missed problems are said, not hidden', () => {
  const checked = summaryWith('done', 0, 2310);
  assert.equal(look(done, checked).says, 'Finished. All 65 hidden problems were found.');
  const missed = { ...done, score: { found: 64, missed: 1, falseAlarms: 0 } };
  assert.equal(look(missed, checked).says, 'Finished. 64 of 65 hidden problems were found, 1 was missed.');
});
