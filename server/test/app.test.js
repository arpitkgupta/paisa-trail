import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/app.js';

test('an unknown address gets a 404 in the agreed error shape', async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  await once(server, 'listening');

  const response = await fetch(`http://localhost:${server.address().port}/nothing-here`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: 'NOT_FOUND', message: 'There is nothing at this address.' },
  });
});
