import { Link } from '../components/Link.jsx';
import { paymentsAddress } from '../lib/address.js';
import { formatCount, formatRupees } from '../lib/money.js';
import { PAYMENT_STATUSES } from '../lib/words.js';

export function PaymentsByStatus({ runId, payments }) {
  return (
    <section className="section" aria-labelledby="status-heading">
      <h2 id="status-heading">Payments by status</h2>
      <p className="muted">What the payment company says happened.</p>
      <ul className="rows">
        {Object.entries(PAYMENT_STATUSES).map(([status, name]) => (
          <StatusRow key={status} name={name} href={paymentsAddress(runId, { status })} {...payments.byStatus[status]} />
        ))}
        <StatusRow name="All payments" href={paymentsAddress(runId)} isTotal {...payments} />
      </ul>
    </section>
  );
}

function StatusRow({ name, href, count, amountPaise, isTotal = false }) {
  return (
    <li className={isTotal ? 'row status-row status-total' : 'row status-row'}>
      <Link className="row-link" href={href}>
        {name}
      </Link>
      <p className="problem-count">
        {formatCount(count)} {count === 1 ? 'payment' : 'payments'}
      </p>
      <p className="problem-amount">{formatRupees(amountPaise)}</p>
    </li>
  );
}
