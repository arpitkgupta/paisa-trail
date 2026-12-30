import { Link } from '../components/Link.jsx';
import { Time } from '../components/Time.jsx';
import { paymentAddress } from '../lib/address.js';
import { formatRupees } from '../lib/money.js';
import { ORDER_STATUSES, PAYMENT_STATUSES, problemName, REFUND_STATUSES } from '../lib/words.js';
import { noProblems } from './parts.jsx';

// The list on a phone. The whole row is the link.
export function PaymentRows({ runId, payments, matchingState }) {
  return (
    <ul className="payment-rows">
      {payments.map((payment) => (
        <li key={payment.paymentId} className="row payment-row">
          <Link className={payment.problems.length > 0 ? 'row-link missing' : 'row-link'} href={paymentAddress(runId, payment.paymentId)}>
            {payment.problems.map(problemName).join(', ') || noProblems(matchingState)}
          </Link>
          <strong className="payment-amount">{formatRupees(payment.amountPaise)}</strong>
          <p className="small muted payment-more">
            <Time at={payment.startedAt} />. {inShort(payment)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function inShort({ status, orderStatus, refundStatus }) {
  const says = [`Payment: ${lower(PAYMENT_STATUSES, status)}`];
  says.push(orderStatus === null ? 'no order found' : `order: ${lower(ORDER_STATUSES, orderStatus)}`);
  if (refundStatus !== null) says.push(`refund: ${lower(REFUND_STATUSES, refundStatus)}`);
  return `${says.join(', ')}.`;
}

const lower = (names, code) => (names[code] ?? code).toLowerCase();
