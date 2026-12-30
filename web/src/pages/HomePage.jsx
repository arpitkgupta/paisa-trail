import { lazy, Suspense } from 'react';
import { usesExamples } from '../api/client.js';
import { PageHeading } from '../components/PageHeading.jsx';
import { DOTS } from '../demo/dots.js';
import { SavedRun } from '../demo/SavedRun.jsx';
import { Stage } from '../demo/Stage.jsx';
import { StartRun } from '../demo/StartRun.jsx';
import { PROBLEMS } from '../lib/words.js';
import { Trail } from '../payment/Trail.jsx';
import { examplePayment } from './example-payment.js';

// DEV is repeated here so the build drops the file, not only the link to it.
const ExampleRuns = import.meta.env.DEV && usesExamples ? lazy(() => import('../example/ExampleRuns.jsx')) : null;

export function HomePage() {
  return (
    <>
      <Stage
        dots={{ arrived: DOTS }}
        caption="One dot for each of the 1,000 payments. This is a drawing, not a result: you get that from the button."
      >
        <PageHeading className="headline">Where did the money go?</PageHeading>
        <p className="lead">
          Money left the account, but the order says failed. We make 1,000 simulated payments, break some on purpose, and
          find where the money got stuck.
        </p>
        <StartRun />
        <SavedRun />
      </Stage>
      <div className="home-more">
        <section className="section" aria-labelledby="example-heading">
          <h2 id="example-heading">An example: ₹499 that got stuck</h2>
          <p className="muted">
            The bank took the money at 2:44 pm, but the payment company and the shop both recorded a failure. The customer has
            paid and has no order.
          </p>
          <Trail story={examplePayment} isSmall />
        </section>
        <section className="section" aria-labelledby="kinds-heading">
          <h2 id="kinds-heading">What it looks for</h2>
          <ul className="rows">
            {Object.entries(PROBLEMS).map(([code, { name, meaning }]) => (
              <li key={code} className="row">
                <p className="kind-name">{name}</p>
                <p className="muted">{meaning}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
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
