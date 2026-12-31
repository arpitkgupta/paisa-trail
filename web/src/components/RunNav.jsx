import { paymentsAddress, summaryAddress } from '../lib/address.js';
import { Link } from './Link.jsx';

// inside: the page shown is part of the current one, not that page itself.
export function RunNav({ runId, current, inside = false }) {
  const pages = { summary: ['All problems', summaryAddress(runId)], payments: ['All payments', paymentsAddress(runId)] };
  const mark = inside ? 'true' : 'page';
  return (
    <nav className="run-nav" aria-label="This run">
      {Object.entries(pages).map(([page, [name, href]]) => (
        <Link key={page} href={href} aria-current={page === current ? mark : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
