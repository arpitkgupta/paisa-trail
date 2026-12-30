import { lazy, Suspense } from 'react';
import { usesExamples } from '../api/client.js';
import { PageHeading } from '../components/PageHeading.jsx';
import { SavedRun } from '../demo/SavedRun.jsx';
import { StartRun } from '../demo/StartRun.jsx';
import { PROBLEMS } from '../lib/words.js';

// DEV is repeated here so the build drops the file, not only the link to it.
const ExampleRuns = import.meta.env.DEV && usesExamples ? lazy(() => import('../example/ExampleRuns.jsx')) : null;

export function HomePage() {
  return (
    <>
      <PageHeading>Money left your account, but the order says failed</PageHeading>
      <p className="lead">
        The button makes 1,000 simulated payments and breaks some of them on purpose. Then Paisa Trail compares the
        shop&apos;s orders, the payment company&apos;s messages and the bank&apos;s statement, and shows you what went
        wrong and where the money is.
      </p>
      <StartRun />
      <SavedRun />
      <section className="panel" aria-labelledby="kinds-heading">
        <h2 id="kinds-heading">What it looks for</h2>
        <ul className="rows">
          {Object.entries(PROBLEMS).map(([code, { name, meaning }]) => (
            <li key={code} className="row">
              <div className="row-name">
                <strong>{name}</strong>
                <p className="small">{meaning}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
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
