import { Time } from '../components/Time.jsx';
import { formatRupees } from '../lib/money.js';
import { EVENTS, MISSING_EVENTS, SOURCES } from '../lib/words.js';

export function Timeline({ events, matchingState }) {
  return (
    <section className="panel" aria-labelledby="timeline-heading">
      <h2 id="timeline-heading">Step by step</h2>
      <p className="muted small">
        What the shop, the payment company and the bank each recorded, oldest first.
        {matchingState !== 'done' && " The bank's part isn't here until this run has been checked."}
      </p>
      <ol className="timeline">
        {events.map((event, index) => (
          // Two events can be the same in every field, so only their place tells them apart.
          <Event key={index} event={event} />
        ))}
      </ol>
    </section>
  );
}

function Event({ event }) {
  const { at, source, type, amountPaise, missing } = event;
  const names = missing ? MISSING_EVENTS : EVENTS;
  return (
    <li className={missing ? 'event event-missing' : 'event'}>
      <p className="event-when small">
        {missing && (type === 'bank.credit' ? 'Expected by ' : 'Expected around ')}
        <Time at={at} />
      </p>
      <p className="event-what">
        <span className={`source source-${source}`}>{SOURCES[source] ?? source}</span>
        {missing && <strong>Missing: </strong>}
        {names[type] ?? type}
      </p>
      {amountPaise !== null && <p className="event-amount">{formatRupees(amountPaise)}</p>}
      <Origin event={event} />
    </li>
  );
}

function Origin({ event: { refundId, lineId, matchedBy } }) {
  if (!refundId && !lineId) return null;
  return (
    <p className="event-origin code">
      {[refundId, lineId].filter(Boolean).join(' ')}
      {matchedBy === 'amount_and_time' && ' (matched by amount and time)'}
      {matchedBy === 'reference' && ' (matched by reference number)'}
    </p>
  );
}
