import { caseAddress, pickCase } from '../lib/cases.js';
import { formatRupees } from '../lib/money.js';
import { problemName } from '../lib/words.js';
import { Link } from './Link.jsx';

// The one thing to press after a result: a case like the one on the start page, or the first there is.
export function StartHere({ runId, problems, cases }) {
  const first = problems.find(({ count }) => count > 0);
  if (!first) return null;
  const example = pickCase(cases, first.code);
  const href = caseAddress(runId, first.code, cases);
  if (!example) {
    return (
      <Link className="main-action" href={href}>
        Start with: {problemName(first.code)}
      </Link>
    );
  }
  const amount = formatRupees(example.amountPaise);
  return (
    <>
      <p className="lead">
        {first.code === 'DEBITED_NOT_CONFIRMED' ? (
          <>
            <strong>Start with one like the ₹499.</strong> The bank took {amount}, but no order was confirmed.
          </>
        ) : (
          <strong>Start with this one.</strong>
        )}
      </p>
      <Link className="main-action" href={href}>
        Follow the {amount}
      </Link>
    </>
  );
}
