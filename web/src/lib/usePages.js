import { useEffect, useState } from 'react';
import { addPage } from './addPage.js';

const FIRST_PAGE = { cursor: null };
const NOTHING_YET = { request: null, items: [], nextCursor: null, error: null };

// A list that arrives page by page. loadPage(cursor, signal) gives { items, nextCursor }. It and idOf must stay the same
// between renders. We're loading whenever the latest request isn't the one that was answered.
export function usePages(loadPage, idOf) {
  const [request, setRequest] = useState(FIRST_PAGE);
  const [answer, setAnswer] = useState(NOTHING_YET);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadPage(request.cursor, signal).then(
      (page) => {
        if (signal.aborted) return;
        setAnswer((before) => ({
          request,
          items: addPage(before.items, page.items, idOf),
          nextCursor: page.nextCursor,
          error: null,
        }));
      },
      (error) => {
        if (!signal.aborted) setAnswer((before) => ({ ...before, request, error }));
      },
    );
    return () => controller.abort();
  }, [loadPage, idOf, request]);

  const { items, nextCursor, error } = answer;
  return {
    items,
    nextCursor,
    error,
    isLoading: answer.request !== request,
    loadMore: () => setRequest({ cursor: nextCursor }),
    tryAgain: () => setRequest({ cursor: request.cursor }), // a new object, so it's a new request
  };
}
