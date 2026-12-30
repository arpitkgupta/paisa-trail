import { Link } from '../components/Link.jsx';
import { paymentAddress, paymentsAddress } from '../lib/address.js';

export function OtherTries({ runId, payment, otherPaymentIds }) {
  if (otherPaymentIds.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="tries-heading">
      <h2 id="tries-heading">Other tries for the same order</h2>
      <p>The customer tried to pay for this order more than once. Each try has a page of its own.</p>
      <ul className="id-links">
        {otherPaymentIds.map((paymentId) => (
          <li key={paymentId}>
            <Link href={paymentAddress(runId, paymentId)}>{paymentId}</Link>
          </li>
        ))}
      </ul>
      <p>
        <Link href={paymentsAddress(runId, { q: payment.orderId })}>Compare all tries in one list</Link>
      </p>
    </section>
  );
}
