import { askPatiently } from '../lib/patience.js';

const SLOW_AFTER_MS = 1500;

// Wakes the site with a request that changes nothing, and only then asks for a run, once. The answer is the id of the
// run to open: a new one, or the one already going.
export async function startRun({ getHealth, startDemoRun, onSlow, onAwake, signal }) {
  const slow = setTimeout(onSlow, SLOW_AFTER_MS);
  try {
    await askPatiently(getHealth, signal);
  } finally {
    clearTimeout(slow);
  }
  onAwake();
  try {
    const { runId } = await startDemoRun(signal);
    return { runId, isNew: true };
  } catch (error) {
    if (error.code === 'ALREADY_RUNNING' && error.runId) return { runId: error.runId, isNew: false };
    // With no answer from our own server, the run may have started. Pressing again is safe: it leads to that run.
    if (error.mayPass && !error.code) error.mayHaveStarted = true;
    throw error;
  }
}
