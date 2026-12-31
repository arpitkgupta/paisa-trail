import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { Loading } from '../components/States.jsx';
import { paymentsAddress, unmatchedAddress } from '../lib/address.js';
import { formatCount } from '../lib/money.js';
import { useSummary } from '../summary/useSummary.js';
import { Filters } from './Filters.jsx';
import { PaymentList } from './PaymentList.jsx';

export function PaymentsPage({ runId, filters }) {
  const { summary, error } = useSummary(runId);
  // An empty "problems" can mean "none found" or "nobody looked". Only the summary knows which.
  const matchingState = summary?.matching.state ?? null;
  const waiting = summary?.messages.waiting ?? 0;

  return (
    <>
      <RunNav runId={runId} current="payments" />
      <PageHeading className="page-title">All payments</PageHeading>
      {summary && <p className="muted">Simulated run: {summary.label}. Newest first.</p>}
      <Filters runId={runId} filters={filters} />
      {matchingState === 'not_run' && (
        <p className="notice">These payments haven&apos;t been checked for problems yet.</p>
      )}
      {matchingState === 'waiting' && (
        <p className="notice">
          Checking these payments for problems now. The list loads again by itself when that&apos;s done.
        </p>
      )}
      {filters.problem === 'UNMATCHED' && (
        <p className="notice">
          These are payments that a bank entry might belong to. Some entries fit no payment at all.{' '}
          <Link href={unmatchedAddress(runId)}>See every bank entry with no payment</Link>
        </p>
      )}
      {waiting > 0 && (
        <p className="notice">
          {formatCount(waiting)} messages are still waiting, so this list may not be complete. Reload the page to see new
          payments.
        </p>
      )}
      {/* Each set of filters gets a list of its own. When the filters change, the old list is gone, so an answer
          that comes late has nowhere to appear. The same goes for a finished check. The list waits for the summary:
          rows loaded before a check finished would otherwise be labelled "No problem found". */}
      {summary || error ? (
        <PaymentList
          key={`${paymentsAddress(runId, filters)} ${summary?.matching.finishedAt}`}
          runId={runId}
          filters={filters}
          matchingState={matchingState}
        />
      ) : (
        <Loading>Loading payments…</Loading>
      )}
    </>
  );
}
