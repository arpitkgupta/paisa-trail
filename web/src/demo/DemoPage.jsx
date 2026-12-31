import { useEffect, useState } from 'react';
import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { StartHere } from '../components/StartHere.jsx';
import { Failed } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { summaryAddress } from '../lib/address.js';
import { formatCount } from '../lib/money.js';
import { ProblemRows } from '../summary/ProblemRows.jsx';
import { RiskHeading } from '../summary/RiskHeading.jsx';
import { Coins } from './Coins.jsx';
import { Proof } from './Proof.jsx';
import { describeProgress, readSteps } from './progress.js';
import { forgetRun, readSavedRun } from './saved-run.js';
import { StartRun } from './StartRun.jsx';
import { Steps } from './Steps.jsx';
import { useAllProblems } from './useAllProblems.js';
import { useDemoRun } from './useDemoRun.js';

const SLOW_AFTER_MS = 2500;

export function DemoPage({ runId }) {
  const { answer, error, reload } = useDemoRun(runId);
  const isGone = error?.code === 'RUN_NOT_FOUND';
  const steps = answer && readSteps(answer.run, answer.summary);
  const { problems, isReady } = useAllProblems(runId, answer?.run.state === 'done');
  const hasResult = answer?.run.state === 'done' && isReady;

  function tryAgain() {
    document.getElementById('page-heading').focus({ preventScroll: true }); // the button is about to go away
    reload();
  }

  if (isGone) return <Gone runId={runId} />;
  return (
    <>
      <div className={hasResult ? 'stage' : 'stage stage-live'}>
        <div className="stage-words">
          {hasResult ? <Found {...answer} problems={problems} /> : <Question run={answer?.run} />}
          {/* The only part a screen reader follows by itself. It changes once a step, not once a second. */}
          <p className={answer ? 'hidden' : undefined} role="status">
            {!error && (answer ? describeProgress(answer.run, steps) : <LoadingWords />)}
          </p>
          {error && <Failed error={error} onRetry={tryAgain} />}
          {answer?.run.state === 'failed' && <Stopped runId={runId} />}
          {answer && !hasResult && <Steps steps={steps} isOld={error !== null} />}
        </div>
        {hasResult ? (
          <ProblemRows runId={runId} problems={answer.summary.problems} cases={problems} hasCoins={problems !== null} />
        ) : (
          <div className="coin-field" data-field />
        )}
        {/* Without the list of problems no coin can be placed, and the rows draw their own marks. */}
        {(!hasResult || problems) && <Coins arrived={answer?.summary.payments.count ?? 0} problems={hasResult ? problems : null} />}
      </div>
      {hasResult && <Proof run={answer.run} />}
      {answer && <Notes run={answer.run} />}
    </>
  );
}

function Question({ run }) {
  if (run?.state === 'failed') return <PageHeading className="question">This run stopped before it was finished</PageHeading>;
  return (
    <>
      <PageHeading className="question">
        {run?.planted ? `${formatCount(run.planted)} problems are hidden here.` : 'Problems are being hidden here.'} Can Paisa
        Trail find them?
      </PageHeading>
      <p className="lead">These are 1,000 simulated payments. Paisa Trail isn&apos;t told where the problems are.</p>
    </>
  );
}

function Found({ run, summary, problems }) {
  const { found, missed } = run.score;
  return (
    <>
      <RiskHeading amountPaise={summary.moneyAtRiskPaise} />
      <p className="lead">
        That&apos;s simulated money that is missing, late, taken twice or unexplained. Paisa Trail found{' '}
        {missed === 0 ? `all ${formatCount(run.planted)}` : `${formatCount(found)} of the ${formatCount(run.planted)}`} hidden
        problems. Each red mark is a problem it reported.
      </p>
      <StartHere runId={run.runId} problems={summary.problems} cases={problems} />
    </>
  );
}

function LoadingWords() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSlow ? 'Waking the site up. This can take a little while.' : 'Loading this run…';
}

function Notes({ run }) {
  return (
    <div className="muted small run-notes">
      <p>
        All of these payments are simulated. Anyone with this page&apos;s link can see this run. It&apos;s removed after{' '}
        <Time at={run.removedAt} />.
      </p>
      {readSavedRun() !== run.runId && (
        <p>
          If you opened a link someone sent you, this is their run. <Link href="/">Start your own</Link>, and theirs stays
          as it is.
        </p>
      )}
    </div>
  );
}

function Stopped({ runId }) {
  return (
    <>
      <p className="lead">
        Something went wrong on our side, or the run took longer than the 3 minutes it&apos;s allowed. So there&apos;s no
        result for it. You can start a new one, or <Link href={summaryAddress(runId)}>see what arrived</Link>.
      </p>
      <StartRun />
    </>
  );
}

function Gone({ runId }) {
  useEffect(() => {
    if (readSavedRun() === runId) forgetRun();
  }, [runId]);
  return (
    <div className="stage-words">
      <PageHeading className="question">This run isn&apos;t here any more</PageHeading>
      <p className="lead">
        Runs are removed after 24 hours. If yours is newer, the link may be cut short. You can start a new one with 1,000
        simulated payments.
      </p>
      <StartRun />
    </div>
  );
}
