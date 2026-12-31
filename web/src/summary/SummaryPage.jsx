import { KindList } from '../components/KindList.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { StartHere } from '../components/StartHere.jsx';
import { Empty, Loading } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { formatCount, formatRupees } from '../lib/money.js';
import { useCases } from '../lib/useCases.js';
import { Messages } from './Messages.jsx';
import { PaymentsByStatus } from './PaymentsByStatus.jsx';
import { ProblemRows } from './ProblemRows.jsx';
import { RiskHeading } from './RiskHeading.jsx';
import { useSummary } from './useSummary.js';

export function SummaryPage({ runId }) {
  const { summary, error, reload } = useSummary(runId);
  return (
    <>
      <RunNav runId={runId} current="summary" />
      {summary && <Summary summary={summary} error={error} reload={reload} />}
      {!summary && <PageHeading className="page-title">All problems</PageHeading>}
      {!summary && error && <RunFailed error={error} onRetry={reload} />}
      {!summary && !error && <Loading>Loading this run…</Loading>}
    </>
  );
}

function Summary({ summary, error, reload }) {
  const { runId, label, asOf, messages, payments, matching } = summary;
  return (
    <>
      {error && (
        <p className="notice" role="status">
          The last refresh didn&apos;t work, so these figures may be old. {error.message}
        </p>
      )}
      {payments.count === 0 && <NothingYet messages={messages} reload={reload} />}
      {payments.count > 0 && (matching.state === 'done' ? <Checked summary={summary} /> : <NotChecked state={matching.state} />)}
      {payments.count > 0 && <PaymentsByStatus runId={runId} payments={payments} />}
      <Messages messages={messages} />
      <p className="muted small">
        Simulated run: {label}. Records judged as of <Time at={asOf} />.
      </p>
    </>
  );
}

function Checked({ summary }) {
  const { runId, matching, moneyAtRiskPaise, problems, payments, messages } = summary;
  const cases = useCases(runId, true);
  const count = problems.reduce((sum, problem) => sum + problem.count, 0);
  return (
    <div className="stage">
      <div className="stage-words">
        <RiskHeading amountPaise={moneyAtRiskPaise} />
        <p className="lead">
          {count === 0 ? 'No problems' : `${formatCount(count)} ${count === 1 ? 'problem' : 'problems'}`} found in{' '}
          {formatCount(payments.count)} simulated {payments.count === 1 ? 'payment' : 'payments'}, worth{' '}
          {formatRupees(payments.amountPaise)} in all.
        </p>
        <StartHere runId={runId} problems={problems} cases={cases} />
        <p className="muted small">
          Checked <Time at={matching.finishedAt} />.
          {messages.waiting > 0 && ' Messages are still arriving, so this may change.'}{' '}
          {count > 0 && 'An order with two problems is in both rows, but counts once in the total.'}
        </p>
      </div>
      <ProblemRows runId={runId} problems={problems} cases={cases} />
    </div>
  );
}

// No numbers here, not even zeros: nothing has been checked.
function NotChecked({ state }) {
  const isChecking = state === 'waiting';
  return (
    <>
      <div className="stage-words">
        <PageHeading className="result-heading">{isChecking ? 'Checking now' : 'Not checked yet'}</PageHeading>
        <p className="lead" role="status">
          {isChecking
            ? "We are comparing the bank's statement, the payment company's messages and the shop's orders. This page updates by itself when that's done."
            : "The bank's statement, the payment company's messages and the shop's orders haven't been compared for this run, so we can't say yet whether any money is stuck."}
        </p>
      </div>
      <KindList title="What the check will look for" />
    </>
  );
}

function NothingYet({ messages, reload }) {
  const areComing = messages.waiting > 0;
  return (
    <>
      <PageHeading className="page-title">All problems</PageHeading>
      <Empty title={areComing ? 'The first payments are on their way' : 'No payments have arrived yet'}>
        {areComing ? (
          <p>This page updates by itself.</p>
        ) : (
          <button type="button" onClick={reload}>
            Look again
          </button>
        )}
      </Empty>
    </>
  );
}
