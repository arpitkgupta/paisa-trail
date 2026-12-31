import { formatCount } from '../lib/money.js';

export function Proof({ run: { planted, score } }) {
  const { found, missed, falseAlarms } = score;
  return (
    <section className="two-columns" aria-labelledby="proof-heading">
      <h2 id="proof-heading">Did it find everything?</h2>
      <div className="proof-words">
        <p>
          {missed === 0 ? 'Yes, this time.' : 'Not this time.'} The demo hid {formatCount(planted)} problems, and Paisa Trail
          wasn&apos;t told where. It found {formatCount(found)}, missed {missed === 0 ? 'none' : formatCount(missed)} and
          raised {falseAlarms === 0 ? 'no' : formatCount(falseAlarms)} false {falseAlarms === 1 ? 'alarm' : 'alarms'}.
        </p>
        {falseAlarms > 0 && (
          <p>
            A false alarm is a problem reported where there isn&apos;t one. One reported with a wrong amount or payment
            counts as both missed and a false alarm.
          </p>
        )}
        {missed > 0 && <p className="notice">So the amounts above may be wrong.</p>}
      </div>
    </section>
  );
}
