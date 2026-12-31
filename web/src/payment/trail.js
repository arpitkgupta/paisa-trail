import { refundTiming } from './refund-timing.js';

// What happened to a payment, oldest first. A refund that's still on time isn't missing: it's the next thing to happen,
// so it comes last. `others` are payments for the same order, told together with this one when it was charged twice.
export function readTrail(story, others = []) {
  const events = [story, ...others].flatMap((one) => one.events);
  const onTheirWay = story.refunds.filter((refund) => refundTiming(refund, story) === 'on_time');
  return [...withoutRepeats(events), ...onTheirWay.map(expectedRefund)];
}

// Both payments of an order have the order's own events.
function withoutRepeats(events) {
  const once = new Map(events.map((event, index) => [event.source === 'shop' ? `${event.type} ${event.at} ${event.missing}` : index, event]));
  return [...once.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function expectedRefund({ refundId, amountPaise, dueAt }) {
  return {
    at: dueAt,
    source: 'bank',
    type: 'bank.credit',
    amountPaise,
    refundId,
    lineId: null,
    matchedBy: null,
    missing: false,
    isExpected: true,
  };
}
