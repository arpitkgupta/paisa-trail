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
