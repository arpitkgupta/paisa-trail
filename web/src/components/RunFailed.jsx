import { Link } from './Link.jsx';
import { Failed } from './States.jsx';

export function RunFailed({ error, onRetry }) {
  return (
    <Failed error={error} onRetry={onRetry}>
      {error.code === 'RUN_NOT_FOUND' && <Link href="/">Go to the start page</Link>}
    </Failed>
  );
}
