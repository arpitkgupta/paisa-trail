// Whether a refund is late is asked at asOf, the run's own clock, never at the visitor's. Same rule as docs/api.md.
// ISO times in UTC sort the same as text, but Date.parse doesn't mind if one of them has no milliseconds.
export function refundTiming(refund, { refunds, asOf, matchingState }) {
  const dueAt = Date.parse(refund.dueAt);
  if (refund.arrivedAt) return Date.parse(refund.arrivedAt) > dueAt ? 'arrived_late' : 'arrived';
  if (matchingState !== 'done') return 'not_checked';
  if (refund.status === 'failed' && refunds.some((other) => isNewer(other, refund))) return 'replaced';
  if (Date.parse(asOf) > dueAt) return 'late';
  return refund.status === 'failed' ? 'failed' : 'on_time';
}

function isNewer(a, b) {
  const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  return difference === 0 ? a.refundId > b.refundId : difference > 0;
}
