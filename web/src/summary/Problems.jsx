import { Link } from '../components/Link.jsx';
import { paymentsAddress, unmatchedAddress } from '../lib/address.js';
import { PROBLEMS, problemName } from '../lib/words.js';
import { Figures } from './Figures.jsx';

export function Problems({ runId, matching, problems }) {
  if (matching.state !== 'done') return <ProblemsToLookFor />;
  return (
    <section className="panel" aria-labelledby="problems-heading">
      <h2 id="problems-heading">Problems by type</h2>
      <ul className="rows">
        {problems.map(({ code, count, amountPaise }) => (
          <li key={code} className={count === 0 ? 'row row-zero' : 'row'}>
            <div className="row-name">
              <Link href={problemAddress(runId, code)}>{problemName(code)}</Link>
              <p className="small">{PROBLEMS[code]?.meaning}</p>
              <p className="code">{code}</p>
            </div>
            <Figures count={count} one="found" many="found" amountPaise={amountPaise} />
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
    <section className="panel" aria-labelledby="problems-heading">
      <h2 id="problems-heading">What the check will look for</h2>
      <ul className="rows">
        {Object.entries(PROBLEMS).map(([code, { name, meaning }]) => (
          <li key={code} className="row">
            <div className="row-name">
              <strong>{name}</strong>
              <p className="small">{meaning}</p>
              <p className="code">{code}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
