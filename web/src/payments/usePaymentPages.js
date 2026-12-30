import { useCallback } from 'react';
import { getPayments } from '../api/client.js';
import { usePages } from '../lib/usePages.js';

const idOf = ({ paymentId }) => paymentId;

// One list for one set of filters.
export function usePaymentPages(runId, { status, problem, q }) {
  const loadPage = useCallback(
    async (cursor, signal) => {
      const { payments, nextCursor } = await getPayments(runId, { status, problem, q, cursor }, signal);
      return { items: payments, nextCursor };
    },
    [runId, status, problem, q],
  );
  return usePages(loadPage, idOf);
}
