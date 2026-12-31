import { Link } from '../components/Link.jsx';
import { paymentsAddress, unmatchedAddress } from '../lib/address.js';
import { caseAddress } from '../lib/cases.js';
import { formatCount, formatRupees } from '../lib/money.js';
import { problemName } from '../lib/words.js';
import { Marks } from './Marks.jsx';

// What was found, one row for each kind. `cases` are the problems to pick an example from. With hasCoins the marks are
// left out, because the coins of the live page land there.
export function ProblemRows({ runId, problems, cases, hasCoins = false }) {
  return (
    <ul className={hasCoins ? 'problem-rows problem-rows-late' : 'problem-rows'}>
      {problems.map(({ code, count, amountPaise }) => (
        <li key={code} className="problem-row">
          <div className="problem-what">
            <h2>{problemName(code)}</h2>
            <p className="small">
              {count === 0 ? <span className="muted">None found</span> : <Link href={listAddress(runId, code)}>{countInWords(code, count)}</Link>}
            </p>
          </div>
          {hasCoins ? <span className="marks" data-pile={code} /> : <Marks count={count} isEntry={code === 'UNMATCHED'} />}
          <div className="problem-amount">
            <p>{formatRupees(amountPaise)}</p>
            {count > 0 && (
              <p className="small">
                <Link href={caseAddress(runId, code, cases)} aria-label={`See one: ${problemName(code)}`}>
                  See one
                </Link>
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

const THINGS = {
  DOUBLE_DEBIT: ['order', 'orders'],
  REFUND_LATE: ['refund', 'refunds'],
  UNMATCHED: ["entry on the bank's statement", "entries on the bank's statement"],
};

function countInWords(code, count) {
  const [one, many] = THINGS[code] ?? ['payment', 'payments'];
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

// A bank entry may fit no payment at all, so the payment list can't show them all.
function listAddress(runId, code) {
  return code === 'UNMATCHED' ? unmatchedAddress(runId) : paymentsAddress(runId, { problem: code });
}
