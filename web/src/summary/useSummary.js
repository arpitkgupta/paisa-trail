import { useCallback } from 'react';
import { getSummary } from '../api/client.js';
import { useRefreshing } from '../lib/useRefreshing.js';

// The check starts only after the last message is handled, so there are two things to wait for.
const isUnfinished = ({ messages, matching }) => messages.waiting > 0 || matching.state === 'waiting';

export function useSummary(runId) {
  const load = useCallback((signal) => getSummary(runId, signal), [runId]);
  const { answer: summary, error, reload } = useRefreshing(load, isUnfinished);
  return { summary, error, reload };
}
