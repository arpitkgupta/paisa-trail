import { useEffect, useState } from 'react';
import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';
import { Failed } from '../components/States.jsx';
import { Time } from '../components/Time.jsx';
import { summaryAddress } from '../lib/address.js';
import { formatCount } from '../lib/money.js';
import { countForPicture } from './dots.js';
import { describeProgress, readSteps } from './progress.js';
import { Result } from './Result.jsx';
import { forgetRun, readSavedRun } from './saved-run.js';
import { Stage } from './Stage.jsx';
import { StartRun } from './StartRun.jsx';
import { Steps } from './Steps.jsx';
import { useAllProblems } from './useAllProblems.js';
import { useDemoRun } from './useDemoRun.js';

const SLOW_AFTER_MS = 2500;

export function DemoPage({ runId }) {
  const { answer, error, reload } = useDemoRun(runId);
  const isGone = error?.code === 'RUN_NOT_FOUND';
  const steps = answer && readSteps(answer.run, answer.summary);
  const problems = useAllProblems(runId, answer?.run.state === 'done');
  const picture = problems && countForPicture(problems);

  function tryAgain() {
    document.getElementById('page-heading').focus({ preventScroll: true }); // the button is about to go away
    reload();
  }

  return (
    <>
      <Stage
        dots={!isGone && { arrived: answer?.summary.payments.count ?? 0, withProblem: picture?.payments ?? null }}
        caption={answer && <Caption arrived={answer.summary.payments.count} picture={picture} />}
      >
        <PageHeading>1,000 payments, some broken on purpose</PageHeading>
        {answer && !isGone && <BigCount {...answer} />}
        {/* The only part a screen reader follows by itself. It changes once a step, not once a second. */}
        <p className="demo-progress" role="status">
          {isGone && <>This run isn&apos;t here any more.</>}
          {!error && (answer ? describeProgress(answer.run, steps) : <LoadingWords />)}
        </p>
        {answer?.run.state === 'done' && (
          <Link className="main-action" href={summaryAddress(runId)}>
            See where the money went
          </Link>
        )}
        {answer?.run.state === 'failed' && <Stopped runId={runId} />}
        {isGone && <Gone runId={runId} />}
        {error && !isGone && <Failed error={error} onRetry={tryAgain} />}
      </Stage>
      {answer && !isGone && <Details {...answer} steps={steps} problems={problems} isOld={error !== null} />}
    </>
  );
}

function BigCount({ run, summary }) {
  if (run.state === 'done') {
    return (
      <p className="big-answer">
        {formatCount(run.score.found)} of {formatCount(run.planted)}
      </p>
    );
  }
  return (
    <p className="arrived">
      <span className="big-answer">{formatCount(summary.payments.count)}</span>{' '}
      {summary.payments.count === 1 ? 'payment has' : 'payments have'} arrived
    </p>
  );
}

function Caption({ arrived, picture }) {
  if (!picture) return <>One dot is one payment. It fills when the payment arrives. Its place means nothing.</>;
  const { payments, bankLines } = picture;
  return (
    <>
      <span className="dot-key">
        <span className="key-problem" aria-hidden="true" />
        {formatCount(payments)} {payments === 1 ? 'payment has' : 'payments have'} a problem.
      </span>{' '}
      <span className="dot-key">
        <span className="key-fine" aria-hidden="true" />
        {formatCount(arrived - payments)} have none.
      </span>{' '}
      {bankLines > 0 && (
        <span className="dot-key">
          <span className="key-line" aria-hidden="true" />
          {formatCount(bankLines)} {bankLines === 1 ? 'more problem is a line' : 'more problems are lines'} on the bank&apos;s statement, not
          in the picture.
        </span>
      )}{' '}
      Two payments can share one problem, and one payment can have two. A dot&apos;s place means nothing.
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

function Details({ run, summary, steps, problems, isOld }) {
  return (
    <>
      {run.state === 'done' && <Result run={run} summary={summary} problems={problems} />}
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
    <>
      <p className="lead">
        Runs are removed after 24 hours. If yours is newer, the link may be cut short. You can start a new one.
      </p>
      <StartRun />
    </>
  );
}
