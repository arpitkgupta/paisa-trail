import { lazy, Suspense } from 'react';
import { usesExamples } from '../api/client.js';
import { PageHeading } from '../components/PageHeading.jsx';

// DEV is repeated here so the build drops the file, not only the link to it.
const ExampleRuns = import.meta.env.DEV && usesExamples ? lazy(() => import('../example/ExampleRuns.jsx')) : null;

export function HomePage() {
  return (
    <>
      <PageHeading>Where did the money go?</PageHeading>
      <p className="lead">
        Paisa Trail compares the shop&apos;s orders, the payment company&apos;s messages and the bank&apos;s statement
        to find money stuck in failed payments. No run is open yet: a run is one set of simulated payments, and it opens
        from its own link.
      </p>
      {ExampleRuns && (
        <Suspense>
          <ExampleRuns />
        </Suspense>
      )}
    </>
  );
}
