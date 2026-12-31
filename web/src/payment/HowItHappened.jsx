import { formatRupees } from '../lib/money.js';
import { formatShortTime } from '../lib/time.js';
import { EVENTS, MISSING_EVENTS, SOURCES } from '../lib/words.js';
import { readTrail } from './trail.js';

// Every step in order, with the one that should be there and isn't.
export function HowItHappened({ story, others }) {
  return (
    <ol className="log">
      {readTrail(story, others).map((step, index) => (
        // Two steps can be the same in every field, so only their place tells them apart.
        <Step key={index} step={step} usualAmount={story.payment.amountPaise} />
      ))}
    </ol>
  );
}

function Step({ step: { at, source, type, amountPaise, missing, isExpected }, usualAmount }) {
  const when = <time dateTime={at}>{formatShortTime(at, { withSeconds: !isExpected })}</time>;
  return (
    <li className={missing ? 'missing' : undefined}>
      <span className="small">
        {missing && 'Never happened'}
        {isExpected && 'Due by '}
        {!missing && when}
      </span>
      <span className="small">{SOURCES[source] ?? source}</span>
      <span>
        {isExpected ? "The refund isn't back yet, and it's still on time" : ((missing ? MISSING_EVENTS : EVENTS)[type] ?? type)}
        {amountPaise !== null && amountPaise !== usualAmount && `: ${formatRupees(amountPaise)}`}
      </span>
    </li>
  );
}
