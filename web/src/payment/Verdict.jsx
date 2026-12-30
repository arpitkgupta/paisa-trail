import { Link } from '../components/Link.jsx';
import { paymentAddress } from '../lib/address.js';
import { problemName } from '../lib/words.js';
import { readVerdicts } from './verdict.js';

// On the summary this problem is about a bank line. Here the reader is asking about one payment.
const TITLES = { UNMATCHED: "We can't tell if the bank's line is for this payment" };

export function Verdict({ story }) {
  return (
    <section className="panel verdict" aria-label="In short" aria-live="polite">
      {readVerdicts(story).map(({ code, title, text, tone }) => (
        <div key={code ?? title}>
          <h2 className={`status status-${tone}`}>{title ?? TITLES[code] ?? problemName(code)}</h2>
          <p>{text}</p>
        </div>
      ))}
      <SharedBankLine story={story} />
    </section>
  );
}

// A bank line that fits several payments is on none of their time lines, so the top has to lead to the others.
function SharedBankLine({ story }) {
  const { runId, problems, payment } = story;
  const unmatched = problems.filter(({ code }) => code === 'UNMATCHED');
  const others = new Set(unmatched.flatMap(({ paymentIds }) => paymentIds));
  others.delete(payment.paymentId);
  if (others.size === 0) return null;
  return (
    <div className="small">
      <p>The same bank line could also belong to:</p>
      <ul className="id-links">
        {[...others].map((paymentId) => (
          <li key={paymentId}>
            <Link href={paymentAddress(runId, paymentId)}>{paymentId}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
