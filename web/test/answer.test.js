import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, readAnswer, UNREADABLE } from '../src/api/answer.js';

test("the API's own message reaches the page", async () => {
  const error = { code: 'RUN_NOT_FOUND', message: "This run doesn't exist or has been removed." };
  await assert.rejects(readAnswer(Response.json({ error }, { status: 404 })), {
    message: error.message,
    code: 'RUN_NOT_FOUND',
    mayPass: false,
  });
});

test('an answer that is not JSON gets a plain sentence, not the raw page', async () => {
  for (const status of [200, 500, 502]) {
    await assert.rejects(readAnswer(new Response('<h1>Bad gateway</h1>', { status })), {
      message: UNREADABLE,
      mayPass: true,
    });
  }
});

test('trying again is offered when the database is down or the network fails', () => {
  assert.equal(new ApiError('down', { status: 503 }).mayPass, true);
  assert.equal(new ApiError('no network').mayPass, true);
});

test('a refused run says which run is going, or when the limit ends', async () => {
  const running = { code: 'ALREADY_RUNNING', runId: 'run_5f0c1d9e', message: 'Still going.' };
  await assert.rejects(readAnswer(Response.json({ error: running }, { status: 409 })), { runId: 'run_5f0c1d9e' });

  const error = { code: 'TOO_MANY_RUNS', message: 'Too many.' };
  const refused = (value) => readAnswer(Response.json({ error }, { status: 429, headers: { 'Retry-After': value } }));
  await assert.rejects(refused('Wed, 30 Dec 2026 17:05:00 GMT'), { retryAt: '2026-12-30T17:05:00.000Z' });
  const inTenMinutes = Date.now() + 600000;
  await assert.rejects(refused('600'), ({ retryAt }) => Math.abs(Date.parse(retryAt) - inTenMinutes) < 1000);
  await assert.rejects(refused('soon'), { retryAt: null });
});
