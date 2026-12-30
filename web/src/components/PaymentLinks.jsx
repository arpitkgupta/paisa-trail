import { paymentAddress } from '../lib/address.js';
import { Link } from './Link.jsx';

export function PaymentLinks({ runId, paymentIds }) {
  return (
    <ul className="id-links">
      {paymentIds.map((paymentId) => (
        <li key={paymentId}>
          <Link href={paymentAddress(runId, paymentId)}>{paymentId}</Link>
        </li>
      ))}
    </ul>
  );
}
