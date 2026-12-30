import { Link } from '../components/Link.jsx';
import { Time } from '../components/Time.jsx';
import { paymentAddress } from '../lib/address.js';
import { formatRupees } from '../lib/money.js';
import { METHODS, ORDER_STATUSES, PAYMENT_STATUSES, REFUND_STATUSES } from '../lib/words.js';
import { ProblemNames, Status } from './parts.jsx';

export function PaymentTable({ runId, payments, matchingState }) {
  return (
    <table className="payment-table">
      <thead>
        <tr>
          <th scope="col">Payment and order</th>
          <th scope="col">Started</th>
          <th scope="col" className="amount">
            Amount
          </th>
          <th scope="col">Payment company says</th>
          <th scope="col">Shop&apos;s order says</th>
          <th scope="col">Refund</th>
          <th scope="col">Problems</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((payment) => (
          <tr key={payment.paymentId}>
            <th scope="row" className="ids">
              <Link href={paymentAddress(runId, payment.paymentId)}>{payment.paymentId}</Link>
              <span className="muted">{payment.orderId}</span>
            </th>
            <td>
              <Time at={payment.startedAt} />
            </td>
            <td className="amount">
              <strong>{formatRupees(payment.amountPaise)}</strong>
              <span className="muted small">{METHODS[payment.method] ?? payment.method}</span>
            </td>
            <td>
              <Status code={payment.status} names={PAYMENT_STATUSES} />
            </td>
            <td>
              <Status code={payment.orderStatus} names={ORDER_STATUSES} none="No order found" />
            </td>
            <td>
              <Status code={payment.refundStatus} names={REFUND_STATUSES} none="None" />
            </td>
            <td>
              <ProblemNames codes={payment.problems} matchingState={matchingState} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
