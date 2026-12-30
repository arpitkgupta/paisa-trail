import { useEffect, useState } from 'react';
import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { Failed } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { summaryAddress } from '../lib/address.js';
import { describeProgress, readSteps } from './progress.js';
import { Result } from './Result.jsx';
import { forgetRun, readSavedRun } from './saved-run.js';
import { StartRun } from './StartRun.jsx';
import { Steps } from './Steps.jsx';
import { useDemoRun } from './useDemoRun.js';

const SLOW_AFTER_MS = 2500;

export function DemoPage({ runId }) {
  const { answer, error, reload } = useDemoRun(runId);
  const isGone = error?.code === 'RUN_NOT_FOUND';
  const steps = answer && readSteps(answer.run, answer.summary);

  function tryAgain() {
    document.getElementById('page-heading').focus({ preventScroll: true }); // the button is about to go away
    reload();
  }

  return (
    <>
      <PageHeading>1,000 payments, some broken on purpose</PageHeading>
      {/* The only part a screen reader follows by itself. It changes once a step, not once a second. */}
      <p className="lead demo-progress" role="status">
        {isGone && <>This run isn&apos;t here any more.</>}
        {!error && (answer ? describeProgress(answer.run, steps) : <LoadingWords />)}
      </p>
      {isGone && <Gone runId={runId} />}
      {error && !isGone && <Failed error={error} onRetry={tryAgain} />}
      {answer && !isGone && <Run {...answer} steps={steps} isOld={error !== null} />}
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

function Run({ run, summary, steps, isOld }) {
  return (
    <>
      {run.state === 'done' && <Result run={run} summary={summary} />}
      {run.state === 'failed' && <Stopped runId={run.runId} />}
      <Steps steps={steps} isOld={isOld} />
      <div className="muted small run-notes">
        <p>
          All of these payments are simulated. Anyone with this page&apos;s link can see this run. It&apos;s removed
          after <Time at={run.removedAt} />.
        </p>
        {readSavedRun() !== run.runId && (
          <p>
            If you opened a link someone sent you, this is their run.{' '}
            <Link href="/">Start your own</Link>, and theirs stays as it is.
          </p>
        )}
      </div>
    </>
  );
}

function Stopped({ runId }) {
  return (
    <div className="state state-failed">
      <p>
        Something went wrong on our side, or the run took longer than the 3 minutes it&apos;s allowed. So there&apos;s no
        result for it. You can start a new one, or <Link href={summaryAddress(runId)}>see what arrived</Link>.
      </p>
      <StartRun />
    </div>
  );
}

function Gone({ runId }) {
  useEffect(() => {
    if (readSavedRun() === runId) forgetRun();
  }, [runId]);
  return (
    <div className="state">
      <p>Runs are removed after 24 hours. If yours is newer, the link may be cut short. You can start a new one.</p>
      <StartRun />
    </div>
  );
}
