import { Link } from '../components/Link.jsx';
import { PaymentLinks } from '../components/PaymentLinks.jsx';
import { unmatchedAddress } from '../lib/address.js';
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
  if (unmatched.length === 0) return null;
  return (
    <div className="small">
      {others.size > 0 && (
        <>
          <p>The same bank line could also belong to:</p>
          <PaymentLinks runId={runId} paymentIds={[...others]} />
        </>
      )}
      <p>
        <Link href={unmatchedAddress(runId)}>See every bank line with no payment</Link>
      </p>
    </div>
  );
}
