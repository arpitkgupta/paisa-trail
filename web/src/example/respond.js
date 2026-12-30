// Stands in for the API while working on the page. Development only: see src/api/client.js.
import { PAYMENT_STATUSES, PROBLEMS } from '../lib/words.js';
import { exampleDemoRun, exampleDemoSummary, exampleStart } from './demo.js';
import { examplePage } from './payments.js';
import { exampleProblems } from './problems.js';
import { exampleStories } from './stories.js';
import { exampleSummaries } from './summaries.js';

const NOT_FOUND = [404, 'RUN_NOT_FOUND', "This run doesn't exist or has been removed."];
const FAILURES = {
  run_broken: [503, 'DATABASE_DOWN', "The database isn't answering. Please try again in a moment."],
};
const NEVER_ANSWERS = 'run_loading';
const NO_NETWORK = 'run_offline';

export async function exampleResponse(path, { signal, method }) {
  const url = new URL(path, 'http://example.invalid');
  if (url.pathname === '/api/health' || method === 'POST') {
    await wait(300, signal);
    return exampleStart(method);
  }
  if (url.pathname.startsWith('/api/demo/runs/')) {
    await wait(150, signal);
    const run = exampleDemoRun(url.pathname.split('/').at(-1));
    return run ? Response.json(run) : failure(...NOT_FOUND);
  }
  const [, , , runId, view, paymentId] = url.pathname.split('/');

  await wait(runId === NEVER_ANSWERS ? 1e9 : 150, signal);
  if (runId === NO_NETWORK) throw new TypeError('No network');

  const summary = exampleSummaries[runId]?.() ?? exampleDemoSummary(runId);
  if (!summary) return failure(...(FAILURES[runId] ?? NOT_FOUND));
  if (view === 'summary') return Response.json({ runId, ...summary });

  const stories = exampleStories(runId, summary);
  if (view === 'payments' && paymentId) {
    const story = stories.find(({ payment }) => payment.paymentId === paymentId);
    return story ? Response.json(story) : failure(404, 'PAYMENT_NOT_FOUND', 'This run has no payment with this id.');
  }

  const query = Object.fromEntries(url.searchParams);
  const wrong = wrongFilter({ ...query, problem: query.problem ?? query.code });
  if (wrong) return failure(400, 'INVALID_QUERY', `"${wrong}" has a value we don't know.`);
  if (view === 'problems') return Response.json(exampleProblems(stories, summary, query));
  return Response.json(examplePage(stories, query));
}

function wrongFilter({ status, problem }) {
  if (status && !Object.hasOwn(PAYMENT_STATUSES, status)) return 'status';
  if (problem && !Object.hasOwn(PROBLEMS, problem)) return 'problem';
  return null;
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
