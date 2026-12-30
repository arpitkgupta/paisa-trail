import { useEffect, useRef } from 'react';
import { formatCount } from '../lib/money.js';

// One button for "load more" and "try again", so the keyboard's place on the page isn't lost between them.
export function ListEnd({ pages, one, many }) {
  const { items, nextCursor, error, isLoading, loadMore, tryAgain } = pages;
  const count = items.length;
  const hasMore = nextCursor !== null;
  const countRef = useRef(null);
  const hadMore = useRef(hasMore);
  useEffect(() => {
    // The button goes away with the last page. If it had the focus, move that to the count.
    if (hadMore.current && !hasMore && document.activeElement === document.body) {
      countRef.current.focus({ preventScroll: true });
    }
    hadMore.current = hasMore;
  }, [hasMore]);

  const buttonText = error ? 'Try again' : 'Load more';
  return (
    <div className="list-end">
      <p ref={countRef} tabIndex={-1} role="status">
        {hasMore
          ? `Showing the first ${formatCount(count)} ${many}`
          : `That's all: ${formatCount(count)} ${count === 1 ? one : many}`}
      </p>
      {error && !isLoading && (
        <p className="list-error" role="alert">
          The next {many} didn&apos;t load. {error.message}
        </p>
      )}
      {hasMore && (
        <button type="button" aria-disabled={isLoading} onClick={() => !isLoading && (error ? tryAgain() : loadMore())}>
          {isLoading ? 'Loading…' : buttonText}
        </button>
      )}
    </div>
  );
}
