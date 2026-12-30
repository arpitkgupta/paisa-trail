// Stands in for the API while working on the page. Development only: see src/api/client.js.
import { exampleSummaries } from './summaries.js';

const NOT_FOUND = [404, 'RUN_NOT_FOUND', "This run doesn't exist or has been removed."];
const FAILURES = {
  run_broken: [503, 'DATABASE_DOWN', "The database isn't answering. Please try again in a moment."],
};
const NEVER_ANSWERS = 'run_loading';
const NO_NETWORK = 'run_offline';

export async function exampleResponse(path, signal) {
  const url = new URL(path, 'http://example.invalid');
  const [, , , runId] = url.pathname.split('/');

  await wait(runId === NEVER_ANSWERS ? 1e9 : 150, signal);
  if (runId === NO_NETWORK) throw new TypeError('No network');

  const summary = exampleSummaries[runId]?.();
  if (!summary) return failure(...(FAILURES[runId] ?? NOT_FOUND));
  return Response.json({ runId, ...summary });
}

function failure(status, code, message) {
  return Response.json({ error: { code, message } }, { status });
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    setTimeout(resolve, ms);
    signal.addEventListener('abort', () => reject(signal.reason));
  });
}
