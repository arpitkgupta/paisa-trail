import { CaseTop } from '../components/CaseTop.jsx';
import { KindSteps, NextKind } from '../components/Kinds.jsx';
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
import { useCases } from '../lib/useCases.js';
import { readEntryPicture } from '../payment/picture.js';
import { readEntry } from '../payment/words-for-story.js';
import { useSummary } from '../summary/useSummary.js';
import { useUnmatchedPages } from './useUnmatchedPages.js';

export function UnmatchedPage({ runId }) {
  const { summary, error, reload } = useSummary(runId);
  return (
    <>
      <RunNav runId={runId} current="summary" inside />
      {summary && <Entries runId={runId} matching={summary.matching} />}
      {!summary && <Title />}
      {!summary && error && <RunFailed error={error} onRetry={reload} />}
      {!summary && !error && <Loading>Loading bank entries…</Loading>}
      <p className="muted small">Simulated bank statement. Times are in Indian time.</p>
    </>
  );
}

const Title = () => <PageHeading className="page-title">Bank entries with no payment</PageHeading>;

// An empty list means "none" only after the check is done, so nothing is asked for before that.
function Entries({ runId, matching }) {
  if (matching.state === 'done') return <EntryList key={matching.finishedAt} runId={runId} />;
  return (
    <>
      <Title />
      {matching.state === 'waiting' ? (
        <Loading>Checking now. This page updates by itself.</Loading>
      ) : (
        <Empty title="Not checked yet">
          <p>This run&apos;s bank statement hasn&apos;t been compared with its payments.</p>
        </Empty>
      )}
    </>
  );
}

function EntryList({ runId }) {
  const pages = useUnmatchedPages(runId);
  const cases = useCases(runId, true);
  const { items: problems, error, isLoading, tryAgain } = pages;
  if (problems.length === 0) {
    return (
      <>
        <Title />
        {isLoading && <Loading>Loading bank entries…</Loading>}
        {!isLoading && error && <RunFailed error={error} onRetry={tryAgain} />}
        {!isLoading && !error && (
          <Empty title="None. Every bank entry has its payment.">
            <Link href={summaryAddress(runId)}>Back to all problems</Link>
          </Empty>
        )}
      </>
    );
  }
  const [first, ...rest] = problems;
  return (
    <>
      <KindSteps runId={runId} code="UNMATCHED" problems={cases} />
      <FirstEntry runId={runId} problem={first} cases={cases} />
      <section className="section" aria-labelledby="rest-heading">
        <h2 id="rest-heading">{rest.length > 0 ? 'The other bank entries with no payment' : 'There are no others'}</h2>
        <ul className="rows">
          {rest.map((problem) => (
            <Entry key={problem.lines[0].lineId} runId={runId} problem={problem} />
          ))}
        </ul>
        <ListEnd pages={pages} one="bank entry" many="bank entries" />
      </section>
    </>
  );
}

function FirstEntry({ runId, problem, cases }) {
  const { amountPaise, first, second, where } = readEntry(problem);
  return (
    <>
      <CaseTop amount={formatRupees(amountPaise)} first={first} second={second} picture={readEntryPicture(problem)} />
      <div className="two-columns">
        <section className="answer" aria-labelledby="where-heading">
          <h2 id="where-heading">Where is the money now?</h2>
          <p className="answer-short">{where}</p>
          <p>Paisa Trail doesn&apos;t guess with money. It leaves this one for a person to decide.</p>
          <NextKind runId={runId} code="UNMATCHED" problems={cases} />
        </section>
        <section className="answer" aria-labelledby="why-heading">
          <h2 id="why-heading">Why nobody can tell</h2>
          <p>{problem.reason}</p>
          <Details runId={runId} problem={problem} />
        </section>
      </div>
    </>
  );
}

function Entry({ runId, problem }) {
  const { amountPaise, first } = readEntry(problem);
  return (
    <li className="row entry">
      <h3>
        {formatRupees(amountPaise)} {first}
      </h3>
      <p>{problem.reason}</p>
      <Details runId={runId} problem={problem} />
    </li>
  );
}

function Details({ runId, problem: { paymentIds, lines: [entry] } }) {
  return (
    <>
      {paymentIds.length > 0 && (
        <div className="small">
          <p>It could belong to:</p>
          <PaymentLinks runId={runId} paymentIds={paymentIds} />
        </div>
      )}
      <p className="muted small">
        On the bank&apos;s statement at <Time at={entry.postedAt} />.
      </p>
      <p className="code">
        {entry.lineId}, {entry.bankReference ? `reference ${entry.bankReference}` : 'no reference number'}
      </p>
    </>
  );
}
