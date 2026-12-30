import { Link } from '../components/Link.jsx';
import { paymentAddress } from '../lib/address.js';
import { formatCount, formatRupees } from '../lib/money.js';
import { problemName } from '../lib/words.js';

export function Result({ run, summary, problems }) {
  const { found, missed, falseAlarms } = run.score;
  const amount = formatRupees(summary.moneyAtRiskPaise);
  return (
    <div className="result">
      <section className="section" aria-labelledby="risk-heading">
        <h2 id="risk-heading">Money at risk</h2>
        <p className={summary.moneyAtRiskPaise > 0 ? 'big-money missing' : 'big-money'} style={{ '--characters': amount.length }}>
          {amount}
        </p>
        <p>Simulated money that is missing, late, taken twice or not explained by the records.</p>
        {problems && <ExamplePayment runId={run.runId} problem={pickExample(problems)} />}
      </section>
      <section className="section" aria-labelledby="score-heading">
        <h2 id="score-heading">How well it did</h2>
        <p>
          We hid {formatCount(run.planted)} problems among 1,000 simulated payments and didn&apos;t tell the part that
          looks for them. It found {formatCount(found)}, missed {missed === 0 ? 'none' : formatCount(missed)} and raised{' '}
          {falseAlarms === 0 ? 'no' : formatCount(falseAlarms)} false {falseAlarms === 1 ? 'alarm' : 'alarms'}. A false
          alarm is a problem reported where there isn&apos;t one. One reported with a wrong amount or payment counts as both
          missed and a false alarm.
        </p>
        {missed > 0 && (
          <p className="notice">
            {missed === 1 ? 'The missed problem' : 'Each missed problem'} is either not in the summary, or listed with a wrong
            amount or payment. So the money at risk may be wrong.
          </p>
        )}
      </section>
    </div>
  );
}

// Money taken for an order that failed is the easiest to understand, so one of those comes first.
function pickExample(problems) {
  const withPayment = problems.filter(({ paymentIds }) => paymentIds.length > 0);
  return withPayment.find(({ code }) => code === 'DEBITED_NOT_CONFIRMED') ?? withPayment[0] ?? null;
}

function ExamplePayment({ runId, problem }) {
  if (!problem) return null;
  return (
    <p>
      <Link className="example-link" href={paymentAddress(runId, problem.paymentIds[0])}>
        Follow one payment&apos;s money
      </Link>
      <br />
      <span className="small muted">
        {problemName(problem.code)}: {formatRupees(problem.amountPaise)}
      </span>
    </p>
  );
}
