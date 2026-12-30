import { Link } from './Link.jsx';
import { Failed } from './States.jsx';

// children: a way out for the page's own errors, such as a payment that isn't there.
export function RunFailed({ error, onRetry, children }) {
  return (
    <Failed error={error} onRetry={onRetry}>
      {error.code === 'RUN_NOT_FOUND' && <Link href="/">Go to the start page</Link>}
      {children}
    </Failed>
  );
}
