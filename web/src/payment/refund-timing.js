// Whether a refund is late is asked at asOf, the run's own clock, never at the visitor's. Same rule as docs/api.md.
// ISO times in UTC sort the same as text, but Date.parse doesn't mind if one of them has no milliseconds.
export function refundTiming(refund, { refunds, events, asOf, matchingState }) {
  const dueAt = Date.parse(refund.dueAt);
  // arrivedAt is the first bank line, which can be for less than the whole refund.
  if (refund.arrivedAt && arrivedPaise(refund, events) < refund.amountPaise) return 'arrived_in_part';
  if (refund.arrivedAt) return Date.parse(refund.arrivedAt) > dueAt ? 'arrived_late' : 'arrived';
  if (matchingState !== 'done') return 'not_checked';
  if (refund.status === 'failed' && refunds.some((other) => isNewer(other, refund))) return 'replaced';
  if (Date.parse(asOf) > dueAt) return 'late';
  return refund.status === 'failed' ? 'failed' : 'on_time';
}

function arrivedPaise({ refundId }, events) {
  return events
    .filter((event) => event.type === 'bank.credit' && event.refundId === refundId && !event.missing)
    .reduce((sum, event) => sum + event.amountPaise, 0);
}

function isNewer(a, b) {
  const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  return difference === 0 ? a.refundId > b.refundId : difference > 0;
}
