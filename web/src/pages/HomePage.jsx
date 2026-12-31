import { lazy, Suspense } from 'react';
import { usesExamples } from '../api/client.js';
import { CaseTop } from '../components/CaseTop.jsx';
import { KindList } from '../components/KindList.jsx';
import { SavedRun } from '../demo/SavedRun.jsx';
import { StartRun } from '../demo/StartRun.jsx';
import { readPicture } from '../payment/picture.js';
import { examplePayment } from './example-payment.js';

// DEV is repeated here so the build drops the file, not only the link to it.
const ExampleRuns = import.meta.env.DEV && usesExamples ? lazy(() => import('../example/ExampleRuns.jsx')) : null;

export function HomePage() {
  return (
    <>
      <CaseTop
        amount="₹499"
        first="left your account."
        second="The shop says you never paid."
        picture={readPicture(examplePayment)}
      />
      <div className="start">
        <StartRun />
        <div className="start-words">
          <p className="lead">
            Paisa Trail finds payments like this, for the people at a shop who get asked &quot;where&apos;s my money?&quot;
          </p>
          <p className="muted small">
            ₹499 is an example. The demo makes 1,000 simulated payments with problems hidden in them, to test whether
            Paisa Trail finds them all. It takes about half a minute.
          </p>
          <SavedRun />
        </div>
      </div>
      <KindList title="Six ways the records can disagree" />
      <p className="muted small">
        Everything here is simulated: the shop, the payment company, the bank, the people and the money. There&apos;s
        nothing to sign up for, and a run is removed after 24 hours.
      </p>
      {ExampleRuns && (
        <Suspense>
          <ExampleRuns />
        </Suspense>
      )}
    </>
  );
}
