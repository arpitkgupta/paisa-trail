import { Link } from '../components/Link.jsx';
import { paymentsAddress } from '../lib/address.js';
import { PAYMENT_STATUSES } from '../lib/words.js';
import { Figures } from './Figures.jsx';

export function PaymentsByStatus({ runId, payments }) {
  return (
    <section className="panel" aria-labelledby="status-heading">
      <h2 id="status-heading">Payments by status</h2>
      <p className="muted small">What the payment company says happened.</p>
      <ul className="rows">
        {Object.entries(PAYMENT_STATUSES).map(([status, name]) => (
          <li key={status} className="row">
            <Link className="row-name" href={paymentsAddress(runId, { status })}>
              {name}
            </Link>
            <Figures {...payments.byStatus[status]} one="payment" many="payments" />
          </li>
        ))}
        <li className="row row-total">
          <Link className="row-name" href={paymentsAddress(runId)}>
            All payments
          </Link>
          <Figures count={payments.count} amountPaise={payments.amountPaise} one="payment" many="payments" />
        </li>
      </ul>
    </section>
  );
}
