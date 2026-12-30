import { formatTime } from '../lib/time.js';

export function Time({ at }) {
  return <time dateTime={at}>{formatTime(at)}</time>;
}
