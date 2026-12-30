import { useEffect, useState } from 'react';
import { getDemoRun } from '../api/client.js';
import { Link } from '../components/Link.jsx';
import { demoAddress } from '../lib/address.js';
import { askPatiently } from '../lib/patience.js';
import { forgetRun, readSavedRun } from './saved-run.js';

// Offered only once the server says the run is still there, so the link never leads nowhere.
export function SavedRun() {
  const [runId, setRunId] = useState(null);

  useEffect(() => {
    const savedId = readSavedRun();
    if (!savedId) return undefined;
    const controller = new AbortController();
    askPatiently((signal) => getDemoRun(savedId, signal), controller.signal)
      .then(({ removedAt }) => {
        if (Date.parse(removedAt) > Date.now()) setRunId(savedId);
      })
      .catch((error) => {
        if (error.code === 'RUN_NOT_FOUND') forgetRun();
      });
    return () => controller.abort();
  }, []);

  if (!runId) return null;
  return (
    <p>
      You started a run in the last 24 hours. <Link href={demoAddress(runId)}>Go back to your run</Link>
    </p>
  );
}
