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
import { Timeline } from './Timeline.jsx';
import { useStory } from './useStory.js';
import { Verdict } from './Verdict.jsx';

export function StoryPage({ runId, paymentId }) {
  const { story, error, reload } = useStory(runId, paymentId);
  return (
    <>
      <RunNav runId={runId} current="payments" inside />
      <PageHeading>What happened to this payment</PageHeading>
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
  const { runId, asOf, payment } = story;
  return (
    <>
      <div className="payment-facts">
        <p>
          <strong>{formatRupees(payment.amountPaise)}</strong>, {METHODS[payment.method] ?? payment.method}. Started{' '}
          <Time at={payment.startedAt} />.
        </p>
        <p className="muted small">
          Simulated payment. Records judged as of <Time at={asOf} />.
        </p>
        <p className="code">
          {payment.paymentId} for {payment.orderId}
        </p>
      </div>
      {error && (
        <p className="notice" role="status">
          The last refresh didn&apos;t work, so this may be old. {error.message}
        </p>
      )}
      <Verdict story={story} />
      <Timeline events={story.events} matchingState={story.matchingState} />
      <Refunds story={story} />
      <OtherTries runId={runId} payment={payment} otherPaymentIds={story.otherPaymentIds} />
      <MoneyRecords movements={story.movements} />
    </>
  );
}
