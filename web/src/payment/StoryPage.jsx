import { CaseTop } from '../components/CaseTop.jsx';
import { KindSteps, NextKind } from '../components/Kinds.jsx';
import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { PaymentLinks } from '../components/PaymentLinks.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { Loading } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { paymentsAddress, unmatchedAddress } from '../lib/address.js';
import { formatRupees } from '../lib/money.js';
import { useCases } from '../lib/useCases.js';
import { METHODS, problemName } from '../lib/words.js';
import { HowItHappened } from './HowItHappened.jsx';
import { MoneyRecords } from './MoneyRecords.jsx';
import { OtherTries } from './OtherTries.jsx';
import { mainProblem, readPicture } from './picture.js';
import { Refunds } from './Refunds.jsx';
import { useOtherStories } from './useOtherStories.js';
import { useStory } from './useStory.js';
import { readHeadline, readWhereNow } from './words-for-story.js';

export function StoryPage({ runId, paymentId }) {
  const { story, error, reload } = useStory(runId, paymentId);
  const others = useOtherStories(story);
  const cases = useCases(runId, story?.matchingState === 'done');
  const isLoading = !story || !others;
  return (
    <>
      <RunNav runId={runId} current={story && mainProblem(story) ? 'summary' : 'payments'} inside />
      {!isLoading && <Story story={story} others={others} cases={cases} error={error} />}
      {isLoading && <PageHeading className="page-title">One payment</PageHeading>}
      {!story && error && (
        <RunFailed error={error} onRetry={reload}>
          {error.code === 'PAYMENT_NOT_FOUND' && (
            <>
              <p>The link may be cut short or mistyped. Capital and small letters are different.</p>
              <Link href={paymentsAddress(runId)}>See all payments in this run</Link>
            </>
          )}
        </RunFailed>
      )}
      {isLoading && !error && <Loading>Loading this payment…</Loading>}
    </>
  );
}

function Story({ story, others, cases, error }) {
  const { runId, payment, matchingState } = story;
  const problem = mainProblem(story);
  const { amountPaise, first, second } = readHeadline(story);
  const where = readWhereNow(story);
  return (
    <>
      {error && (
        <p className="notice" role="status">
          The last refresh didn&apos;t work, so this may be old. {error.message}
        </p>
      )}
      {problem && <KindSteps runId={runId} code={problem.code} problems={cases} />}
      <CaseTop amount={formatRupees(amountPaise)} first={first} second={second} picture={readPicture(story, others)} />
      <div className="two-columns">
        <section className="answer" aria-labelledby="where-heading">
          <h2 id="where-heading">Where is the money now?</h2>
          <p className="answer-short">{where.title}</p>
          <p>{where.text}</p>
          <OtherProblems story={story} main={problem} />
          <SharedEntry story={story} />
          {problem && <NextKind runId={runId} code={problem.code} problems={cases} />}
        </section>
        <section className="answer" aria-labelledby="how-heading">
          <h2 id="how-heading">How it happened</h2>
          {problem && <p>{problem.reason}</p>}
          {matchingState !== 'done' && <p>The bank&apos;s part isn&apos;t here until this run has been checked.</p>}
          <HowItHappened story={story} others={others} />
        </section>
      </div>
      <details className="section">
        <summary>All the details</summary>
        <Facts story={story} />
        <Refunds story={story} />
        <OtherTries runId={runId} payment={payment} otherPaymentIds={story.otherPaymentIds} />
        <MoneyRecords movements={story.movements} />
      </details>
      <p className="muted small">
        Simulated payment. Times are in Indian time. Records judged as of <Time at={story.asOf} />.
      </p>
    </>
  );
}

function OtherProblems({ story: { problems }, main }) {
  return problems
    .filter((problem) => problem !== main)
    .map((problem, index) => (
      <p key={index}>
        <strong>Also: {problemName(problem.code)}.</strong> {problem.reason}
      </p>
    ));
}

// A bank entry that fits several payments is in none of their stories, so this has to lead to the others.
function SharedEntry({ story: { runId, problems, payment } }) {
  const unmatched = problems.filter(({ code }) => code === 'UNMATCHED');
  if (unmatched.length === 0) return null;
  const others = new Set(unmatched.flatMap(({ paymentIds }) => paymentIds));
  others.delete(payment.paymentId);
  return (
    <div className="small">
      {others.size > 0 && (
        <>
          <p>The same bank entry could also belong to:</p>
          <PaymentLinks runId={runId} paymentIds={[...others]} />
        </>
      )}
      <Link href={unmatchedAddress(runId)}>See every bank entry with no payment</Link>
    </div>
  );
}

function Facts({ story: { payment } }) {
  return (
    <div className="facts">
      <p>
        {formatRupees(payment.amountPaise)} by {METHODS[payment.method] ?? payment.method}, started{' '}
        <Time at={payment.startedAt} />.
      </p>
      <p className="code">
        {payment.paymentId} for {payment.orderId}
      </p>
    </div>
  );
}
