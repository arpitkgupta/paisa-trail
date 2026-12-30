import { Link } from '../components/Link.jsx';
import { ListEnd } from '../components/ListEnd.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { PaymentLinks } from '../components/PaymentLinks.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { Empty, Loading } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { summaryAddress } from '../lib/address.js';
import { formatRupees } from '../lib/money.js';
import { useSummary } from '../summary/useSummary.js';
import { useUnmatchedPages } from './useUnmatchedPages.js';

export function UnmatchedPage({ runId }) {
  const { summary, error, reload } = useSummary(runId);
  return (
    <>
      <RunNav runId={runId} current="summary" inside />
      <PageHeading className="page-title">Bank lines with no payment</PageHeading>
      <p className="lead">
        These are on the bank&apos;s statement, but we can&apos;t tell which payment they belong to. We don&apos;t guess
        with money, so a person needs to look.{summary && ` Simulated run: ${summary.label}.`}
      </p>
      {summary && <Lines runId={runId} matching={summary.matching} />}
      {!summary && error && <RunFailed error={error} onRetry={reload} />}
      {!summary && !error && <Loading>Loading bank lines…</Loading>}
    </>
  );
}

// An empty list means "none" only after the check is done, so nothing is asked for before that.
function Lines({ runId, matching }) {
  if (matching.state === 'waiting') return <Loading>Checking now. This page updates by itself.</Loading>;
  if (matching.state !== 'done') {
    return (
      <Empty title="Not checked yet">
        <p>This run&apos;s bank statement hasn&apos;t been compared with its payments.</p>
      </Empty>
    );
  }
  return <LineList key={matching.finishedAt} runId={runId} />;
}

function LineList({ runId }) {
  const pages = useUnmatchedPages(runId);
  const { items: problems, error, isLoading, tryAgain } = pages;
  if (problems.length === 0) {
    if (isLoading) return <Loading>Loading bank lines…</Loading>;
    if (error) return <RunFailed error={error} onRetry={tryAgain} />;
    return (
      <Empty title="None. Every bank line has its payment.">
        <Link href={summaryAddress(runId)}>Back to the summary</Link>
      </Empty>
    );
  }
  return (
    <>
      <ul className="bank-lines">
        {problems.map((problem) => (
          <BankLine key={problem.lines[0].lineId} runId={runId} problem={problem} />
        ))}
      </ul>
      <ListEnd pages={pages} one="bank line" many="bank lines" />
    </>
  );
}

function BankLine({ runId, problem }) {
  const { reason, paymentIds, lines } = problem;
  const [line] = lines;
  return (
    <li className="bank-line">
      <LooseEnd />
      <h2>
        {formatRupees(line.amountPaise)} {line.direction === 'debit' ? 'taken from a customer' : 'returned to a customer'}
      </h2>
      <p className="muted small">
        On the bank&apos;s statement at <Time at={line.postedAt} />
      </p>
      <p>{reason}</p>
      {paymentIds.length > 0 && (
        <div className="small">
          <p>It could belong to:</p>
          <PaymentLinks runId={runId} paymentIds={paymentIds} />
        </div>
      )}
      <p className="code">
        {line.lineId}, {line.bankReference ? `reference ${line.bankReference}` : 'no reference number'}
      </p>
    </li>
  );
}

// The trail starts at the bank and leads nowhere.
function LooseEnd() {
  return (
    <svg className="loose-end" width="90" height="24" aria-hidden="true">
      <path className="loose-line" d="M12 12H48" />
      <path className="loose-line loose-line-lost" d="M56 12H88" />
      <circle className="node" cx="12" cy="12" r="7" />
    </svg>
  );
}
