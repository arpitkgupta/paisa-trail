import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { test } from 'node:test';
import { generate } from '../src/generate.js';
import { startReceiver } from './helpers/receiver.js';

const SECRET = 'a-secret-only-for-tests-0123456789abcdef';
const CLI = path.join(import.meta.dirname, '..', 'src', 'cli.js');
const RUN_ID = 'run_MadeByTheServer1';
const AS_OF = '2026-06-15T10:30:00.000Z';
const { answers } = generate({ seed: 7, payments: 200, asOf: AS_OF });

// Answers like a server whose check missed the last problem and got the first one's amount wrong.
const answerReads = ({ path: address }) => {
  if (address.includes('/summary')) return { status: 200, body: { asOf: AS_OF, matching: { state: 'done' } } };
  if (!address.includes('/problems')) return null;
  const problems = answers.problems.slice(0, -1).map(({ lineIds, ...problem }, i) => ({
    ...problem,
    amountPaise: problem.amountPaise + (i === 0 ? 1 : 0),
    lines: lineIds.map((lineId) => ({ lineId })),
  }));
  return { status: 200, body: { problems, nextCursor: null } };
};

function startDemo(t, url, { env = { WEBHOOK_SECRET: SECRET }, args = [] } = {}) {
  const child = spawn(
    process.execPath,
    [CLI, 'demo', '--run', RUN_ID, '--url', url, '--seed', '7', '--payments', '200', '--time-scale', '0', ...args],
    { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
  );
  t.after(() => child.kill('SIGKILL'));
  return child;
}

test('demo fills the given run and prints only what was planted and the score', async (t) => {
  const receiver = await startReceiver(t, answerReads);
  const child = startDemo(t, receiver.url);
  const [output, errors, [exitCode]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'close')]);

  assert.equal(errors, '');
  assert.equal(exitCode, 0);
  const planted = answers.problems.length;
  assert.deepEqual(output.trim().split('\n').map((line) => JSON.parse(line)), [
    { planted },
    { score: { found: planted - 2, missed: 2, falseAlarms: 1 } },
  ]);
  assert.equal(receiver.sentTo('/feeds/runs').length, 0, 'it starts no run of its own');
  const posted = receiver.requests.filter((request) => request.bytes.length > 0);
  assert.ok(posted.length > 200 && posted.every((request) => request.json.runId === RUN_ID));
  const eventIds = receiver.sentTo('/webhooks/payments').map((request) => request.json.eventId);
  assert.ok(new Set(eventIds).size < eventIds.length, 'some messages come twice');
  assert.ok(receiver.requests.every((request) => !request.bytes.includes('answers')));
});

test('demo takes the secret only from its environment', async (t) => {
  const child = startDemo(t, 'http://127.0.0.1:1', { env: {} });
  const [errors, [exitCode]] = await Promise.all([text(child.stderr), once(child, 'close')]);
  assert.equal(exitCode, 1);
  assert.match(errors, /WEBHOOK_SECRET must be set in the environment/);
});

test('demo stops when the server that started it is gone', { timeout: 10_000 }, async (t) => {
  const sending = Promise.withResolvers();
  const receiver = await startReceiver(t, (request) => {
    if (request.path === '/webhooks/payments') sending.resolve();
    return answerReads(request);
  });
  const child = startDemo(t, receiver.url, { args: ['--time-scale', '10'] });
  await sending.promise;
  child.disconnect();
  const [exitCode, signal] = await once(child, 'exit');
  // Linux names the signal, Windows gives a code.
  assert.ok(signal === 'SIGKILL' || exitCode === 1, `ended with ${exitCode} ${signal}`);
});
