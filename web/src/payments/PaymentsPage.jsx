import { PageHeading } from '../components/PageHeading.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { paymentsAddress } from '../lib/address.js';
import { formatCount } from '../lib/money.js';
import { useSummary } from '../summary/useSummary.js';
import { Filters } from './Filters.jsx';
import { PaymentList } from './PaymentList.jsx';

export function PaymentsPage({ runId, filters }) {
  const { summary } = useSummary(runId);
  // null until we know: an empty "problems" can mean "none found" or "nobody looked".
  const isChecked = summary && summary.matching.state === 'done';
  const waiting = summary?.messages.waiting ?? 0;

  return (
    <>
      <RunNav runId={runId} current="payments" />
      <PageHeading>Payments</PageHeading>
      {summary && <p className="muted run-label">Simulated run: {summary.label}. Newest first.</p>}
      <Filters runId={runId} filters={filters} />
      {isChecked === false && (
        <p className="notice">These payments haven&apos;t been checked for problems yet.</p>
      )}
      {waiting > 0 && (
        <p className="notice">
          {formatCount(waiting)} messages are still waiting, so this list may not be complete. Reload the page to see new
          payments.
        </p>
      )}
      {/* Each set of filters gets a list of its own. When the filters change, the old list is gone, so an answer
          that comes late has nowhere to appear. */}
      <PaymentList key={paymentsAddress(runId, filters)} runId={runId} filters={filters} isChecked={isChecked} />
    </>
  );
}
