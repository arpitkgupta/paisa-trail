import { refundTiming } from './refund-timing.js';

// The three records, each a lane in the picture.
export const LANES = ['shop', 'payment_company', 'bank'];

// Turns a payment's events into the steps of the trail. The line goes from one record to the next, and it can't go
// through a step that isn't there: `isJoined` is false after a gap, and `isBroken` marks where the line ends at one.
export function readTrail(story) {
  const onTheirWay = story.refunds.filter((refund) => refundTiming(refund, story) === 'on_time');
  const steps = [...story.events, ...onTheirWay.map(expectedRefund)];
  return steps.map((step, index) => {
    const before = steps[index - 1];
    const after = steps[index + 1];
    return {
      ...step,
      lane: LANES.indexOf(step.source),
      laneBefore: before ? LANES.indexOf(before.source) : null,
      isJoined: Boolean(before) && isRecorded(before) && isRecorded(step),
      goesOn: Boolean(after) && isRecorded(after) && isRecorded(step),
      isBroken: isRecorded(step) && Boolean(after?.missing),
    };
  });
}

const isRecorded = ({ missing, isExpected }) => !missing && !isExpected;

// A refund that's still on time isn't missing. It's the next thing to happen.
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
