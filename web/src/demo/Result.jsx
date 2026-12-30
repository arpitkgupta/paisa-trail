import { useEffect, useState } from 'react';
import { getProblems } from '../api/client.js';
import { Link } from '../components/Link.jsx';
import { paymentAddress, summaryAddress } from '../lib/address.js';
import { formatCount, formatRupees } from '../lib/money.js';
import { askPatiently } from '../lib/patience.js';
import { problemName } from '../lib/words.js';

export function Result({ run, summary }) {
  const { runId, planted, score } = run;
  const { found, missed, falseAlarms } = score;
  const amount = formatRupees(summary.moneyAtRiskPaise);
  return (
    <>
      <section className="panel" aria-labelledby="result-heading">
        <h2 id="result-heading">How well it did</h2>
        <p>
          We hid {formatCount(planted)} problems among 1,000 simulated payments and didn&apos;t tell the part that looks
          for them. It found {formatCount(found)}, missed {missed === 0 ? 'none' : formatCount(missed)} and raised{' '}
          {falseAlarms === 0 ? 'no' : formatCount(falseAlarms)} false {falseAlarms === 1 ? 'alarm' : 'alarms'}. A false
          alarm is a problem reported where there isn&apos;t one.
        </p>
        {missed > 0 && (
          <p className="notice">
            {missed === 1 ? 'The missed problem is' : 'The missed problems are'} not in the summary, so the money
            at risk below may be wrong.
          </p>
        )}
      </section>
      <section className="panel" aria-labelledby="risk-heading">
        <h2 id="risk-heading">Money at risk</h2>
        <p className={summary.moneyAtRiskPaise > 0 ? 'big-money money-lost' : 'big-money'} style={{ '--characters': amount.length }}>
          {amount}
        </p>
        <p>Simulated money that is missing, late, taken twice or not explained by the records.</p>
      </section>
      <div className="next-pages">
        <Link className="main-action" href={summaryAddress(runId)}>
          See the summary
        </Link>
        <ExamplePayment runId={runId} />
      </div>
    </>
  );
}

// Money taken for an order that failed is the easiest to understand, so one of those comes first.
function pickExample(problems) {
  const withPayment = problems.filter(({ paymentIds }) => paymentIds.length > 0);
  return withPayment.find(({ code }) => code === 'DEBITED_NOT_CONFIRMED') ?? withPayment[0] ?? null;
}

// An extra: if it doesn't load, the summary still leads to every payment.
function ExamplePayment({ runId }) {
  const [problem, setProblem] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    askPatiently((signal) => getProblems(runId, {}, signal), controller.signal)
      .then(({ problems }) => setProblem(pickExample(problems)))
      .catch(() => {});
    return () => controller.abort();
  }, [runId]);

  if (!problem) return null;
  return (
    <div>
      <Link className="example-link" href={paymentAddress(runId, problem.paymentIds[0])}>
        See what happened to one payment
      </Link>
      <p className="small">
        {problemName(problem.code)}: {formatRupees(problem.amountPaise)}
      </p>
    </div>
  );
}
