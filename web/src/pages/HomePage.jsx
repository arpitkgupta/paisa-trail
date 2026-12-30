import { PageHeading } from '../components/PageHeading.jsx';

export function HomePage() {
  return (
    <>
      <PageHeading>Where did the money go?</PageHeading>
      <p className="lead">
        Paisa Trail compares the shop&apos;s orders, the payment company&apos;s messages and the bank&apos;s statement
        to find money stuck in failed payments. No run is open yet: a run is one set of simulated payments, and it opens
        from its own link.
      </p>
    </>
  );
}
