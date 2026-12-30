import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Link } from '../components/Link.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { Empty, Loading } from '../components/States.jsx';
import { paymentsAddress } from '../lib/address.js';
import { formatCount } from '../lib/money.js';
import { PaymentCards } from './PaymentCards.jsx';
import { PaymentTable } from './PaymentTable.jsx';
import { usePaymentPages } from './usePaymentPages.js';

export function PaymentList({ runId, filters, matchingState }) {
  const { payments, nextCursor, error, isLoading, loadMore, tryAgain } = usePaymentPages(runId, filters);
  const isWide = useIsWide();

  if (payments.length === 0) {
    if (isLoading) return <Loading>Loading payments…</Loading>;
    if (error) return <RunFailed error={error} onRetry={tryAgain} />;
    return <NothingFound runId={runId} filters={filters} matchingState={matchingState} />;
  }

  const View = isWide ? PaymentTable : PaymentCards;
  return (
    <section className="payments" aria-label="Payments">
      <View runId={runId} payments={payments} matchingState={matchingState} />
      <ListEnd
        count={payments.length}
        hasMore={nextCursor !== null}
        error={error}
        isLoading={isLoading}
        onPress={error ? tryAgain : loadMore}
      />
    </section>
  );
}

function NothingFound({ runId, filters, matchingState }) {
  const { status, problem, q } = filters;
  if (!status && !problem && !q) return <Empty title="No payments have arrived yet" />;
  return (
    <Empty title="No payments match these filters">
      {problem && matchingState && matchingState !== 'done' && (
        <p>This run hasn&apos;t been checked for problems yet, so the problem filter can&apos;t find anything.</p>
      )}
      {q && <p>The search needs the whole id. Capital and small letters are different.</p>}
      <Link href={paymentsAddress(runId)}>Show all payments</Link>
    </Empty>
  );
}

// One button for "load more" and "try again", so the keyboard's place on the page isn't lost between them.
function ListEnd({ count, hasMore, error, isLoading, onPress }) {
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
          ? `Showing the first ${formatCount(count)} payments`
          : `That's all: ${formatCount(count)} ${count === 1 ? 'payment' : 'payments'}`}
      </p>
      {error && !isLoading && (
        <p className="list-error" role="alert">
          The next payments didn&apos;t load. {error.message}
        </p>
      )}
      {hasMore && (
        <button type="button" aria-disabled={isLoading} onClick={() => !isLoading && onPress()}>
          {isLoading ? 'Loading…' : buttonText}
        </button>
      )}
    </div>
  );
}

const wideScreen = window.matchMedia('(min-width: 64rem)');

function useIsWide() {
  return useSyncExternalStore(
    (onChange) => {
      wideScreen.addEventListener('change', onChange);
      return () => wideScreen.removeEventListener('change', onChange);
    },
    () => wideScreen.matches,
  );
}
