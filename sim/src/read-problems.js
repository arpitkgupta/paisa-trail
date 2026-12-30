// Asks the server what it found, the way the page does.
import { setTimeout as wait } from 'node:timers/promises';
import { NoAnswerError } from './signed-post.js';

const LOOK_AGAIN_MS = 250;
const WAITS_MS = [500, 1000, 2000, 4000, 8000];

// A busy server says 429 or 503. Reading changes nothing, so asking again is always safe.
async function get(address) {
  for (const waitMs of WAITS_MS) {
    const response = await fetch(address, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (response?.ok) return response.json();
    if (response && response.status < 500 && response.status !== 429) break;
    await wait(waitMs);
  }
  const response = await fetch(address, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new NoAnswerError(`${new URL(address).pathname} answered ${response.status}`);
  return response.json();
}

export const readSummary = (url, runId) => get(`${url}/api/runs/${runId}/summary`);

export async function waitForCheck(url, runId, { limitMs = 120_000 } = {}) {
  const giveUpAt = performance.now() + limitMs;
  while (performance.now() < giveUpAt) {
    const summary = await readSummary(url, runId);
    if (summary.matching.state === 'done') return summary;
    await wait(LOOK_AGAIN_MS);
  }
  throw new NoAnswerError(`the check of ${runId} didn't finish in ${limitMs / 1000} seconds`);
}

export async function readProblems(url, runId) {
  const problems = [];
  let cursor = '';
  while (cursor !== null) {
    const page = await get(`${url}/api/runs/${runId}/problems?limit=100&cursor=${encodeURIComponent(cursor)}`);
    problems.push(...page.problems.map(({ lines, ...problem }) => ({ ...problem, lineIds: lines.map((line) => line.lineId) })));
    cursor = page.nextCursor;
  }
  return problems;
}
