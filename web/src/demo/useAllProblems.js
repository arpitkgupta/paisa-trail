import { useEffect, useState } from 'react';
import { getProblems } from '../api/client.js';
import { askPatiently } from '../lib/patience.js';

const MOST_AT_ONCE = 100;
const LONG_ENOUGH_MS = 4000;

// Every problem of a checked run. `problems` is null until they're here. `isReady` is true once they are, or when it isn't
// worth waiting any longer: the result can be shown without them.
export function useAllProblems(runId, isDone) {
  const [state, setState] = useState({ problems: null, isReady: false });
  useEffect(() => {
    if (!isDone) return undefined;
    const controller = new AbortController();
    const goOnWithout = () => setState((before) => ({ ...before, isReady: true }));
    const timer = setTimeout(goOnWithout, LONG_ENOUGH_MS);
    loadAll(runId, controller.signal).then((problems) => setState({ problems, isReady: true }), goOnWithout);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [runId, isDone]);
  return state;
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
