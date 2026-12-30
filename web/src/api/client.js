import { paymentAddress, summaryAddress, writeQuery } from '../lib/address.js';
import { ApiError, readAnswer, UNREACHABLE } from './answer.js';

// Made-up answers for working on the page without the API: VITE_EXAMPLE_DATA=yes. The build sets DEV to false,
// so neither this switch nor the example data can reach the real site.
export const usesExamples = import.meta.env.DEV && import.meta.env.VITE_EXAMPLE_DATA === 'yes';

export function getSummary(runId, signal) {
  return get(`/api${summaryAddress(runId)}/summary`, signal);
}

// filters: status, problem, q and the cursor of the page to load.
export function getPayments(runId, filters, signal) {
  return get(`/api${summaryAddress(runId)}/payments${writeQuery(filters)}`, signal);
}

export function getStory(runId, paymentId, signal) {
  return get(`/api${paymentAddress(runId, paymentId)}`, signal);
}

// filters: code, and the cursor of the page to load.
export function getProblems(runId, filters, signal) {
  return get(`/api${summaryAddress(runId)}/problems${writeQuery(filters)}`, signal);
}

export function getDemoRun(runId, signal) {
  return get(`/api/demo/runs/${encodeURIComponent(runId)}`, signal);
}

export function getHealth(signal) {
  return get('/api/health', signal);
}

export function startDemoRun(signal) {
  return ask('/api/demo/runs', {
    signal,
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: '{}',
  });
}

function get(path, signal) {
  return ask(path, { signal, headers: { Accept: 'application/json' } });
}

const GIVE_UP_AFTER_MS = 30000;

// Every request the page makes goes through here.
async function ask(path, { signal, ...options }) {
  const { signal: ownSignal, clear } = withTimeLimit(signal);
  try {
    const response = await send(path, { ...options, signal: ownSignal }).catch((error) => {
      if (signal.aborted) throw error;
      throw new ApiError(UNREACHABLE);
    });
    return await readAnswer(response);
  } finally {
    clear();
  }
}

// Without a limit, one request that's never answered would leave the page waiting for ever.
// AbortSignal.any would do this in one line, but phones from before 2024 don't have it.
function withTimeLimit(signal) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, GIVE_UP_AFTER_MS);
  if (signal.aborted) stop();
  signal.addEventListener('abort', stop);
  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    },
  };
}

async function send(path, options) {
  if (usesExamples) {
    const { exampleResponse } = await import('../example/respond.js');
    return exampleResponse(path, options);
  }
  return fetch(path, options);
}
