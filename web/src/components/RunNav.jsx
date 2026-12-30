import { paymentsAddress, summaryAddress } from '../lib/address.js';
import { Link } from './Link.jsx';

export function RunNav({ runId, current }) {
  const pages = { summary: ['Summary', summaryAddress(runId)], payments: ['Payments', paymentsAddress(runId)] };
  return (
    <nav className="run-nav" aria-label="This run">
      {Object.entries(pages).map(([page, [name, href]]) => (
        <Link key={page} href={href} aria-current={page === current ? 'page' : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
