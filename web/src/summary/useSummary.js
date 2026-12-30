import { useCallback, useEffect, useState } from 'react';
import { getSummary } from '../api/client.js';
import { startRefreshing } from './refresher.js';

const REFRESH_EVERY_MS = 5000;

// summary stays on the page when a later refresh fails; error says that it did.
export function useSummary(runId) {
  const [result, setResult] = useState({ summary: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const refresher = startRefreshing({
      load: (signal) => getSummary(runId, signal),
      onAnswer: (summary) => setResult({ summary, error: null }),
      onError: (error) => setResult((before) => ({ ...before, error })),
      expectsMore: (summary) => summary.messages.waiting > 0,
      isHidden: () => document.hidden,
      everyMs: REFRESH_EVERY_MS,
    });
    document.addEventListener('visibilitychange', refresher.visibilityChanged);
    return () => {
      document.removeEventListener('visibilitychange', refresher.visibilityChanged);
      refresher.stop();
    };
  }, [runId, attempt]);

  const reload = useCallback(() => {
    setResult({ summary: null, error: null });
    setAttempt((count) => count + 1);
  }, []);

  return { ...result, reload };
}
