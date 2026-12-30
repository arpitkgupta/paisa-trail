import { Time } from '../components/Time.jsx';
import { formatRupees } from '../lib/money.js';
import { METHODS, ORDER_STATUSES, PAYMENT_STATUSES, REFUND_STATUSES } from '../lib/words.js';
import { ProblemNames, Status } from './parts.jsx';

export function PaymentCards({ payments, isChecked }) {
  return (
    <ul className="payment-cards">
      {payments.map((payment) => (
        <li key={payment.paymentId} className="payment-card">
          <p className="card-top">
            <strong>{formatRupees(payment.amountPaise)}</strong>
            <span className="muted small">{METHODS[payment.method] ?? payment.method}</span>
          </p>
          <p className="muted small">
            <Time at={payment.startedAt} />
          </p>
          <dl>
            <dt>Payment company says</dt>
            <dd>
              <Status code={payment.status} names={PAYMENT_STATUSES} />
            </dd>
            <dt>Shop&apos;s order says</dt>
            <dd>
              <Status code={payment.orderStatus} names={ORDER_STATUSES} none="No order found" />
            </dd>
            <dt>Refund</dt>
            <dd>
              <Status code={payment.refundStatus} names={REFUND_STATUSES} none="None" />
            </dd>
            <dt>Problems</dt>
            <dd>
              <ProblemNames codes={payment.problems} isChecked={isChecked} />
            </dd>
          </dl>
          <p className="ids">
            {payment.paymentId}
            <span className="muted">{payment.orderId}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
