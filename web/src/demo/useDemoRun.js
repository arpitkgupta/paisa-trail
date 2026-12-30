import { useCallback } from 'react';
import { getDemoRun, getSummary } from '../api/client.js';
import { askPatiently } from '../lib/patience.js';
import { useRefreshing } from '../lib/useRefreshing.js';

const EVERY_SECOND = { everyMs: 1000, stopsOnError: true };
const isRunning = ({ run }) => run.state === 'running';

export function useDemoRun(runId) {
  const load = useCallback((signal) => askPatiently((ownSignal) => loadBoth(runId, ownSignal), signal), [runId]);
  return useRefreshing(load, isRunning, EVERY_SECOND);
}

// One after the other. Asked for together, the summary could be from just before the check ended and the run from just
// after. The page would stop looking, because the run is done, and keep the unfinished summary.
async function loadBoth(runId, signal) {
  const run = await getDemoRun(runId, signal);
  const summary = await getSummary(runId, signal);
  return { run, summary };
}
