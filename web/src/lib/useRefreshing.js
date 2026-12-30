import { useCallback, useEffect, useState } from 'react';
import { startRefreshing } from './refresher.js';

// Loads one answer and keeps it fresh for as long as expectsMore(answer) is true. The answer stays on the page when a
// later refresh fails; error says that it did. Both functions must stay the same between renders.
export function useRefreshing(load, expectsMore, { everyMs = 5000, stopsOnError = false } = {}) {
  const [result, setResult] = useState({ answer: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const refresher = startRefreshing({
      load,
      onAnswer: (answer) => setResult({ answer, error: null }),
      onError: (error) => setResult((before) => ({ ...before, error })),
      expectsMore,
      isHidden: () => document.hidden,
      everyMs,
      stopsOnError,
    });
    document.addEventListener('visibilitychange', refresher.visibilityChanged);
    return () => {
      document.removeEventListener('visibilitychange', refresher.visibilityChanged);
      refresher.stop();
    };
  }, [load, expectsMore, everyMs, stopsOnError, attempt]);

  const reload = useCallback(() => {
    setResult({ answer: null, error: null });
    setAttempt((count) => count + 1);
  }, []);

  return { ...result, reload };
}
