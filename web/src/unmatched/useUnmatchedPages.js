import { useCallback } from 'react';
import { getProblems } from '../api/client.js';
import { usePages } from '../lib/usePages.js';

// An UNMATCHED problem is always about one bank entry.
const idOf = ({ lines }) => lines[0].lineId;

export function useUnmatchedPages(runId) {
  const loadPage = useCallback(
    async (cursor, signal) => {
      const { problems, nextCursor } = await getProblems(runId, { code: 'UNMATCHED', cursor }, signal);
      return { items: problems, nextCursor };
    },
    [runId],
  );
  return usePages(loadPage, idOf);
}
