import { useSyncExternalStore } from 'react';
import { Link } from '../components/Link.jsx';
import { ListEnd } from '../components/ListEnd.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { Empty, Loading } from '../components/States.jsx';
import { paymentsAddress } from '../lib/address.js';
import { PaymentCards } from './PaymentCards.jsx';
import { PaymentTable } from './PaymentTable.jsx';
import { usePaymentPages } from './usePaymentPages.js';

export function PaymentList({ runId, filters, matchingState }) {
  const pages = usePaymentPages(runId, filters);
  const { items: payments, error, isLoading, tryAgain } = pages;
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
      <ListEnd pages={pages} one="payment" many="payments" />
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
