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

// Every request the page makes goes through here.
async function get(path, signal) {
  let response;
  try {
    response = await send(path, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError(UNREACHABLE);
  }
  return readAnswer(response);
}

async function send(path, signal) {
  if (usesExamples) {
    const { exampleResponse } = await import('../example/respond.js');
    return exampleResponse(path, signal);
  }
  return fetch(path, { signal, headers: { Accept: 'application/json' } });
}
