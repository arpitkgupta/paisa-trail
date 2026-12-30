import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { Loading } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { paymentsAddress } from '../lib/address.js';
import { formatRupees } from '../lib/money.js';
import { METHODS } from '../lib/words.js';
import { MoneyRecords } from './MoneyRecords.jsx';
import { OtherTries } from './OtherTries.jsx';
import { Refunds } from './Refunds.jsx';
import { Trail } from './Trail.jsx';
import { useStory } from './useStory.js';
import { Verdict } from './Verdict.jsx';

export function StoryPage({ runId, paymentId }) {
  const { story, error, reload } = useStory(runId, paymentId);
  return (
    <>
      <RunNav runId={runId} current="payments" inside />
      <PageHeading className="page-name">What happened to this payment</PageHeading>
      {story && <Story story={story} error={error} />}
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
      {!story && !error && <Loading>Loading this payment…</Loading>}
    </>
  );
}

function Story({ story, error }) {
  const { runId, asOf, payment, matchingState } = story;
  const amount = formatRupees(payment.amountPaise);
  return (
    <>
      <div className="story-top">
        <p className={isAllMissing(story) ? 'big-money missing' : 'big-money'} style={{ '--characters': amount.length }}>
          {amount}
        </p>
        <Verdict story={story} />
        <p className="muted small">
          Simulated payment, {METHODS[payment.method] ?? payment.method}. Started <Time at={payment.startedAt} />. Records
          judged as of <Time at={asOf} />.
        </p>
        <p className="code">
          {payment.paymentId} for {payment.orderId}
        </p>
        {error && (
          <p className="notice" role="status">
            The last refresh didn&apos;t work, so this may be old. {error.message}
          </p>
        )}
      </div>
      <section className="section" aria-labelledby="trail-heading">
        <h2 id="trail-heading">The money&apos;s trail</h2>
        <p className="muted">
          What the shop, the payment company and the bank each recorded, oldest first.
          {matchingState !== 'done' && " The bank's part isn't here until this run has been checked."}
        </p>
        <Trail story={story} />
      </section>
      <Refunds story={story} />
      <OtherTries runId={runId} payment={payment} otherPaymentIds={story.otherPaymentIds} />
      <MoneyRecords movements={story.movements} />
    </>
  );
}

// Red is for missing money. When only a part of the amount is in question, the whole of it isn't red.
function isAllMissing({ problems, payment }) {
  return problems.some(({ amountPaise }) => amountPaise === payment.amountPaise);
}
