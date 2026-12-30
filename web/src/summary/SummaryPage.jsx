import { PageHeading } from '../components/PageHeading.jsx';
import { RunFailed } from '../components/RunFailed.jsx';
import { RunNav } from '../components/RunNav.jsx';
import { Empty, Loading } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { Messages } from './Messages.jsx';
import { MoneyAtRisk } from './MoneyAtRisk.jsx';
import { PaymentsByStatus } from './PaymentsByStatus.jsx';
import { Problems } from './Problems.jsx';
import { useSummary } from './useSummary.js';

export function SummaryPage({ runId }) {
  const { summary, error, reload } = useSummary(runId);
  return (
    <>
      <RunNav runId={runId} current="summary" />
      <PageHeading className="page-name">Money at risk</PageHeading>
      {summary && <Summary summary={summary} error={error} reload={reload} />}
      {!summary && error && <RunFailed error={error} onRetry={reload} />}
      {!summary && !error && <Loading>Loading this run…</Loading>}
    </>
  );
}

function Summary({ summary, error, reload }) {
  const { runId, label, asOf, messages, payments } = summary;
  return (
    <>
      {error && (
        <p className="notice" role="status">
          The last refresh didn&apos;t work, so these figures may be old. {error.message}
        </p>
      )}
      {payments.count === 0 ? (
        <Empty title={messages.waiting > 0 ? 'The first payments are on their way' : 'No payments have arrived yet'}>
          {messages.waiting > 0 ? (
            <p>This page updates by itself.</p>
          ) : (
            <button type="button" onClick={reload}>
              Look again
            </button>
          )}
        </Empty>
      ) : (
        <>
          <MoneyAtRisk summary={summary} />
          <Problems runId={runId} matching={summary.matching} problems={summary.problems} />
          <PaymentsByStatus runId={runId} payments={payments} />
        </>
      )}
      <Messages messages={messages} />
      <p className="muted small">
        Simulated run: {label}. Records judged as of <Time at={asOf} />.
      </p>
    </>
  );
}
