import { useEffect, useState } from 'react';
import { getProblems } from '../api/client.js';
import { askPatiently } from '../lib/patience.js';

const MOST_AT_ONCE = 100;

// Every problem of a checked run, or null until they're here. If they can't be loaded it stays null: the result itself
// doesn't need them.
export function useAllProblems(runId, isDone) {
  const [problems, setProblems] = useState(null);
  useEffect(() => {
    if (!isDone) return undefined;
    const controller = new AbortController();
    loadAll(runId, controller.signal).then(setProblems, () => {});
    return () => controller.abort();
  }, [runId, isDone]);
  return problems;
}

async function loadAll(runId, signal) {
  const all = [];
  let cursor = null;
  do {
    const filters = { limit: MOST_AT_ONCE, cursor };
    const page = await askPatiently((ownSignal) => getProblems(runId, filters, ownSignal), signal);
    all.push(...page.problems);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}
