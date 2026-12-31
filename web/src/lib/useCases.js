import { useEffect, useState } from 'react';
import { getProblems } from '../api/client.js';

const ENOUGH = 100; // more than a demo run has

// Problems to choose a case of each kind from, or null. The page works without them, so a failure isn't shown.
export function useCases(runId, isChecked) {
  const [problems, setProblems] = useState(null);
  useEffect(() => {
    if (!isChecked) return undefined;
    const controller = new AbortController();
    getProblems(runId, { limit: ENOUGH }, controller.signal).then(
      (answer) => setProblems(answer.problems),
      () => {},
    );
    return () => controller.abort();
  }, [runId, isChecked]);
  return problems;
}
