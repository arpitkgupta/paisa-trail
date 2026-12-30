// The rules under "Payment states" in docs/api.md: messages in, state out. Nothing here touches the database.

// The first type in each list that has a message decides the status.
const PAYMENT_RULES = [
  ['payment.paid', 'paid'],
  ['payment.failed', 'failed'],
  ['payment.created', 'created'],
];
const REFUND_RULES = [
  ['refund.processed', 'processed'],
  ['refund.failed', 'failed'],
  ['refund.created', 'created'],
];

// `messages` are all the messages of one payment, as docs/api.md describes them, in any order.
export function rebuildState(messages) {
  const refundMessages = messages.filter((message) => message.refund);
  return { payment: rebuildPayment(messages), refunds: [...groupByRefund(refundMessages).values()].map(rebuildRefund) };
}

function rebuildPayment(messages) {
  // Without a message of its own, all we know about a payment is what its refund messages say.
  const { status, message } = decide(messages, PAYMENT_RULES) ?? { status: 'created', message: latest(messages) };
  const { first, last } = timeSpan(messages);
  return { ...message.payment, status, startedAt: first, updatedAt: last };
}

function rebuildRefund(messages) {
  const { status, message } = decide(messages, REFUND_RULES);
  const { first, last } = timeSpan(messages);
  return { ...message.refund, status, createdAt: first, updatedAt: last };
}

function groupByRefund(messages) {
  return Map.groupBy(messages, (message) => message.refund.refundId);
}

function decide(messages, rules) {
  for (const [type, status] of rules) {
    const candidates = messages.filter((message) => message.type === type);
    if (candidates.length > 0) return { status, message: latest(candidates) };
  }
  return undefined;
}

// Times are compared as times, not as text: "09:14:31Z" and "09:14:31.000Z" are the same moment.
const time = (message) => new Date(message.occurredAt).getTime();

function latest(messages) {
  return messages.reduce((best, message) => (isLater(message, best) ? message : best));
}

// The event id settles equal times, so the answer never depends on which message we happened to read first.
function isLater(a, b) {
  return time(a) === time(b) ? a.eventId > b.eventId : time(a) > time(b);
}

function timeSpan(messages) {
  const times = messages.map(time);
  return { first: new Date(Math.min(...times)), last: new Date(Math.max(...times)) };
}
