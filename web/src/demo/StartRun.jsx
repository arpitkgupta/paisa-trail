import { useEffect, useRef, useState } from 'react';
import { getHealth, startDemoRun } from '../api/client.js';
import { Time } from '../components/Time.jsx';
import { demoAddress } from '../lib/address.js';
import { goTo } from '../lib/navigation.js';
import { saveRun } from './saved-run.js';
import { startRun } from './start-run.js';

const WAITING = {
  asked: 'Starting…',
  waking: 'Waking the site up. It sleeps when nobody is using it, so this can take a little while.',
  starting: 'Starting your run…',
};

export function StartRun() {
  const [stage, setStage] = useState(null); // one of WAITING, or null
  const [error, setError] = useState(null);
  const isBusy = useRef(false); // `stage` changes only at the next render, too late to stop a second quick press
  const leavePage = useRef(null);
  useEffect(() => () => leavePage.current?.(), []);

  async function press() {
    if (isBusy.current) return;
    isBusy.current = true;
    const waking = new AbortController();
    let hasLeft = false;
    let isAwake = false;
    leavePage.current = () => {
      hasLeft = true;
      // Once the run is asked for, its answer is still wanted: it's the only way back to the run.
      if (!isAwake) waking.abort();
    };
    setStage('asked');
    setError(null);
    try {
      const { runId, isNew } = await startRun({
        getHealth,
        startDemoRun,
        signal: waking.signal,
        onSlow: () => setStage('waking'),
        onAwake: () => {
          isAwake = true;
          setStage('starting');
        },
      });
      if (isNew) saveRun(runId);
      if (!hasLeft) goTo(demoAddress(runId));
    } catch (failure) {
      if (hasLeft) return;
      setError(failure);
      setStage(null);
      isBusy.current = false;
    }
  }

  return (
    <div className="start-run">
      <button type="button" className="main-action" aria-disabled={stage !== null} onClick={press}>
        Break 1,000 payments
      </button>
      {/* Always here, so a screen reader notices when the text in it changes. */}
      <div role="status">
        {stage && (
          <p className="waiting">
            <span className="loading-mark" aria-hidden="true" />
            {WAITING[stage]}
          </p>
        )}
        {error && <StartFailed error={error} />}
      </div>
    </div>
  );
}

function StartFailed({ error }) {
  if (error.mayHaveStarted) {
    return (
      <p className="start-failed">
        The server didn&apos;t answer, so we can&apos;t tell whether your run started. Press the button again: if it did
        start and is still going, you&apos;ll be taken to it.
      </p>
    );
  }
  return (
    <p className="start-failed">
      {error.message}
      {error.retryAt && (
        <>
          {' '}
          You can start one after <Time at={error.retryAt} />.
        </>
      )}
    </p>
  );
}
