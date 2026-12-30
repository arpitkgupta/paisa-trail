import { Time } from '../components/Time.jsx';
import { formatCount, formatRupees } from '../lib/money.js';

export function MoneyAtRisk({ summary }) {
  const { matching, moneyAtRiskPaise, problems, payments, messages } = summary;

  if (matching.state === 'waiting') {
    return (
      <section className="panel" aria-labelledby="risk-heading">
        <h2 id="risk-heading">Money at risk</h2>
        <p className="big-answer" role="status">
          Checking now
        </p>
        <p>
          We are comparing the shop&apos;s orders, the payment company&apos;s messages and the bank&apos;s statement. This
          page updates by itself when the check is done.
        </p>
      </section>
    );
  }
  if (matching.state !== 'done') {
    return (
      <section className="panel" aria-labelledby="risk-heading">
        <h2 id="risk-heading">Money at risk</h2>
        <p className="big-answer">Not checked yet</p>
        <p>
          The shop&apos;s orders, the payment company&apos;s messages and the bank&apos;s statement haven&apos;t been
          compared for this run, so we can&apos;t say yet whether any money is stuck.
        </p>
      </section>
    );
  }

  const amount = formatRupees(moneyAtRiskPaise);
  const problemCount = problems.reduce((sum, problem) => sum + problem.count, 0);
  return (
    <section className="panel" aria-labelledby="risk-heading">
      <h2 id="risk-heading">Money at risk</h2>
      <p className={moneyAtRiskPaise > 0 ? 'big-money money-lost' : 'big-money'} style={{ '--characters': amount.length }}>
        {amount}
      </p>
      <p>
        {problemCount === 0
          ? 'No problems found'
          : `${formatCount(problemCount)} ${problemCount === 1 ? 'problem' : 'problems'} found`}
        . This run has {formatCount(payments.count)} {payments.count === 1 ? 'payment' : 'payments'}, worth{' '}
        {formatRupees(payments.amountPaise)} in all.
      </p>
      <p className="muted small">
        Checked <Time at={matching.finishedAt} />.
        {messages.waiting > 0 && ' Messages are still arriving, so this may change.'}
      </p>
    </section>
  );
}
