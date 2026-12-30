import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/api/answer.js';
import { startRun } from '../src/demo/start-run.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const badGateway = () => new ApiError('no proper answer', { status: 502 });

// Each list holds the answers in order; an error in it is thrown.
function press(t, { health = [{}], post }) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = { health: 0, posts: 0, says: [] };
  const answer = (value) => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value));
  const controller = new AbortController();
  const result = startRun({
    getHealth: () => answer(health[seen.health++]),
    startDemoRun: () => answer(post[seen.posts++]),
    onSlow: () => seen.says.push('slow'),
    onAwake: () => seen.says.push('awake'),
    signal: controller.signal,
  });
  result.catch(() => {}); // each test looks at it later
  const pass = async (seconds) => {
    for (let second = 0; second < seconds; second += 1) {
      await settle();
      t.mock.timers.tick(1000);
    }
    await settle();
  };
  return { seen, result, controller, pass };
}

test('a sleeping site is woken first, and the run is asked for once', async (t) => {
  const { seen, result, pass } = press(t, { health: [badGateway(), badGateway(), {}], post: [{ runId: 'run_new' }] });
  await pass(2);
  assert.deepEqual(seen, { health: 2, posts: 0, says: ['slow'] });
  await pass(2);
  assert.deepEqual(await result, { runId: 'run_new', isNew: true });
  assert.deepEqual(seen, { health: 3, posts: 1, says: ['slow', 'awake'] });
});

test('when asking for the run gets no proper answer, it is not asked for again', async (t) => {
  const { seen, result, pass } = press(t, { post: [badGateway(), { runId: 'run_second' }] });
  await pass(60);
  await assert.rejects(result, { mayHaveStarted: true });
  assert.equal(seen.posts, 1);
});

test('a refusal by our own server is not taken for a run that may have started', async (t) => {
  const { result } = press(t, { post: [new ApiError('down', { status: 503, code: 'DATABASE_DOWN' })] });
  await assert.rejects(result, (error) => error.message === 'down' && !error.mayHaveStarted);
});

test('a run already going is opened instead', async (t) => {
  const { result } = press(t, { post: [new ApiError('busy', { status: 409, code: 'ALREADY_RUNNING', runId: 'run_old' })] });
  assert.deepEqual(await result, { runId: 'run_old', isNew: false });
});

test('leaving while the site wakes up asks for no run', async (t) => {
  const { seen, result, controller, pass } = press(t, { health: [badGateway(), {}], post: [{ runId: 'run_new' }] });
  await settle();
  controller.abort();
  await assert.rejects(result);
  await pass(60);
  assert.equal(seen.posts, 0);
});

test('a site that stays down is given up on', async (t) => {
  const { seen, result, pass } = press(t, { health: Array.from({ length: 9 }, badGateway), post: [] });
  await pass(60);
  await assert.rejects(result, { status: 502 });
  assert.deepEqual([seen.health, seen.posts], [5, 0]);
});
