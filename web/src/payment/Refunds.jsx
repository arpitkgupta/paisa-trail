import { Time } from '../components/Time.jsx';
import { formatRupees } from '../lib/money.js';
import { REFUND_STATUSES } from '../lib/words.js';
import { Status } from '../payments/parts.jsx';
import { refundTiming } from './refund-timing.js';

export function Refunds({ story }) {
  const { refunds } = story;
  return (
    <section className="section" aria-labelledby="refunds-heading">
      <h2 id="refunds-heading">{refunds.length > 1 ? 'Refunds' : 'Refund'}</h2>
      {refunds.length === 0 ? (
        <p>No refund has been requested.</p>
      ) : (
        <ul className="rows">
          {refunds.map((refund) => (
            <Refund key={refund.refundId} refund={refund} timing={refundTiming(refund, story)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Refund({ refund, timing }) {
  return (
    <li className="row refund">
      <Timing refund={refund} timing={timing} />
      <p className="refund-amount">{formatRupees(refund.amountPaise)}</p>
      <p className="muted small">
        Requested <Time at={refund.createdAt} />. The payment company says:{' '}
        <Status code={refund.status} names={REFUND_STATUSES} />
      </p>
      <p className="code">{refund.refundId}</p>
    </li>
  );
}

const TIMINGS = {
  arrived: ['came-back', 'Arrived on time'],
  arrived_late: ['came-back', 'Arrived late'],
  arrived_in_part: ['missing', 'Only part of it arrived'],
  on_time: ['', 'Not back yet, still on time'],
  late: ['missing', 'Late'],
  failed: ['missing', 'Failed'],
  replaced: ['', 'Failed, then requested again'],
  not_checked: ['', 'Not checked with the bank yet'],
};

function Timing({ refund, timing }) {
  const [colour, name] = TIMINGS[timing];
  return (
    <>
      <p className={colour}>
        <strong>{name}</strong>
      </p>
      <p>
        {refund.arrivedAt && (
          <>
            {timing === 'arrived_in_part' ? 'The first part reached' : 'Reached'} the customer&apos;s account <Time at={refund.arrivedAt} />.{' '}
          </>
        )}
        {timing !== 'replaced' && (
          <>
            {timing === 'on_time' || timing === 'not_checked' || timing === 'failed' ? 'Due by ' : 'It was due by '}
            <Time at={refund.dueAt} />.
          </>
        )}
      </p>
    </>
  );
}
