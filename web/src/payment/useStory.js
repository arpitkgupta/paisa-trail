import { useCallback } from 'react';
import { getStory } from '../api/client.js';
import { useRefreshing } from '../lib/useRefreshing.js';

const isUnfinished = ({ matchingState }) => matchingState === 'waiting';

export function useStory(runId, paymentId) {
  const load = useCallback((signal) => getStory(runId, paymentId, signal), [runId, paymentId]);
  const { answer: story, error, reload } = useRefreshing(load, isUnfinished);
  return { story, error, reload };
}
