import { useEffect, useState } from 'react';
import { getPayments } from '../api/client.js';
import { addPage } from './addPage.js';

const FIRST_PAGE = { cursor: null };
const NOTHING_YET = { request: null, payments: [], nextCursor: null, error: null };

// One list for one set of filters. We're loading whenever the latest request isn't the one that was answered.
export function usePaymentPages(runId, { status, problem, q }) {
  const [request, setRequest] = useState(FIRST_PAGE);
  const [answer, setAnswer] = useState(NOTHING_YET);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getPayments(runId, { status, problem, q, cursor: request.cursor }, signal).then(
      (page) => {
        if (signal.aborted) return;
        setAnswer((before) => ({
          request,
          payments: addPage(before.payments, page.payments),
          nextCursor: page.nextCursor,
          error: null,
        }));
      },
      (error) => {
        if (!signal.aborted) setAnswer((before) => ({ ...before, request, error }));
      },
    );
    return () => controller.abort();
  }, [runId, status, problem, q, request]);

  const { payments, nextCursor, error } = answer;
  return {
    payments,
    nextCursor,
    error,
    isLoading: answer.request !== request,
    loadMore: () => setRequest({ cursor: nextCursor }),
    tryAgain: () => setRequest({ cursor: request.cursor }), // a new object, so it's a new request
  };
}
