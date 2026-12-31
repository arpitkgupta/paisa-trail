import { summaryAddress } from '../lib/address.js';
import { caseAddress, KINDS, nextKind } from '../lib/cases.js';
import { problemName } from '../lib/words.js';
import { Link } from './Link.jsx';

// Leads through one case of each kind of problem.
export function KindSteps({ runId, code, problems }) {
  const number = KINDS.indexOf(code) + 1;
  if (number === 0) return null;
  return (
    <nav className="kind-steps" aria-label="One case of each kind">
      <ol>
        {KINDS.map((kind, index) => (
          <li key={kind}>
            <Link
              href={caseAddress(runId, kind, problems)}
              aria-label={`Kind ${index + 1}: ${problemName(kind)}`}
              aria-current={kind === code ? 'step' : undefined}
            >
              {index + 1}
            </Link>
          </li>
        ))}
      </ol>
      <p>
        Kind {number} of {KINDS.length}: <strong>{problemName(code)}</strong>
      </p>
    </nav>
  );
}

export function NextKind({ runId, code, problems }) {
  const next = nextKind(code, problems);
  return next ? (
    <Link className="main-action" href={caseAddress(runId, next, problems)}>
      Next kind: {lowerFirst(problemName(next))}
    </Link>
  ) : (
    <Link className="main-action" href={summaryAddress(runId)}>
      Back to all problems
    </Link>
  );
}

const lowerFirst = (text) => text[0].toLowerCase() + text.slice(1);
