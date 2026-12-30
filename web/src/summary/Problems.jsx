import { Link } from '../components/Link.jsx';
import { paymentsAddress, unmatchedAddress } from '../lib/address.js';
import { formatCount, formatRupees } from '../lib/money.js';
import { PROBLEMS, problemName } from '../lib/words.js';
import { Marks } from './Marks.jsx';

export function Problems({ runId, matching, problems }) {
  if (matching.state !== 'done') return <ProblemsToLookFor />;
  return (
    <section className="section" aria-labelledby="problems-heading">
      <h2 id="problems-heading">Problems by type</h2>
      <ul className="rows">
        {problems.map(({ code, count, amountPaise }) => (
          <li key={code} className={count === 0 ? 'row problem problem-none' : 'row problem'}>
            <div className="problem-what">
              <Link className="row-link" href={problemAddress(runId, code)}>
                {problemName(code)}
              </Link>
              <p className="small muted">{PROBLEMS[code]?.meaning}</p>
            </div>
            <Marks count={count} />
            <p className="problem-count">{formatCount(count)} found</p>
            <p className="problem-amount">{formatRupees(amountPaise)}</p>
          </li>
        ))}
      </ul>
      <p className="muted small">
        A payment with two problems is in both rows, but counts once in the money at risk. So the rows can add up to
        more.
      </p>
    </section>
  );
}

// An unmatched bank line may fit no payment at all, so the payment list can't show them all.
function problemAddress(runId, code) {
  return code === 'UNMATCHED' ? unmatchedAddress(runId) : paymentsAddress(runId, { problem: code });
}

// No numbers here, not even zeros: nothing has been checked.
function ProblemsToLookFor() {
  return (
    <section className="section" aria-labelledby="problems-heading">
      <h2 id="problems-heading">What the check will look for</h2>
      <ul className="rows">
        {Object.entries(PROBLEMS).map(([code, { name, meaning }]) => (
          <li key={code} className="row">
            <strong>{name}</strong>
            <p className="small muted">{meaning}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
