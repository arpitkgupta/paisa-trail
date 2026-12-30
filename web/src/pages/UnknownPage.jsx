import { Link } from '../components/Link.jsx';
import { PageHeading } from '../components/PageHeading.jsx';

export function UnknownPage() {
  return (
    <>
      <PageHeading>There&apos;s no page here</PageHeading>
      <p className="lead">The link may be cut short or mistyped. Check it against the one you were given.</p>
      <p>
        <Link href="/">Go to the start page</Link>
      </p>
    </>
  );
}
