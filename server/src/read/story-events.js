// The events of one payment's story, from all three records, as docs/api.md describes them.
// Nothing here touches the database.

// Events at the same moment are shown in this order.
const TYPES = [
  'order.created',
  'payment.created',
  'payment.paid',
  'payment.failed',
  'refund.created',
  'refund.processed',
  'refund.failed',
  'bank.debit',
  'bank.credit',
  'order.pending',
  'order.paid',
  'order.failed',
];

// `order` is null when the shop has none. `lines` are the bank lines matched to this payment or its refunds.
export function makeEvents({ payment, order, refunds, messages, lines, problems }) {
  const events = [
    ...(order ? orderEvents(order) : []),
    ...messages.map(messageEvent),
    ...lines.map(lineEvent),
    ...problems.map((problem) => findGap(problem, { payment, order, refunds, messages, lines })).filter(Boolean),
  ];
  return events.sort(byTimeTypeAndId).map(({ event }) => event);
}

function byTimeTypeAndId(a, b) {
  const byType = TYPES.indexOf(a.event.type) - TYPES.indexOf(b.event.type);
  return a.event.at - b.event.at || byType || (a.id < b.id ? -1 : 1);
}

function orderEvents({ orderId, status, amountPaise, createdAt, updatedAt }) {
  const event = { id: orderId, source: 'shop', amountPaise };
  return [
    makeEvent({ ...event, type: 'order.created', at: createdAt }),
    makeEvent({ ...event, type: `order.${status}`, at: updatedAt }),
  ];
}

function messageEvent({ eventId, type, occurredAt, payment, refund }) {
  return makeEvent({
    id: eventId,
    source: 'payment_company',
    type,
    at: new Date(occurredAt),
    amountPaise: (refund ?? payment).amountPaise,
    refundId: refund?.refundId,
  });
}

function lineEvent({ lineId, direction, amountPaise, postedAt, refundId, matchedBy }) {
  return makeEvent({
    id: lineId, source: 'bank', type: `bank.${direction}`, at: postedAt, amountPaise, refundId, lineId, matchedBy,
  });
}

// What should have happened and didn't. Only three kinds of problem have such an event.
function findGap(problem, { payment, order, refunds, messages, lines }) {
  if (problem.code === 'DEBITED_NOT_CONFIRMED') {
    const debit = lines.find((line) => line.direction === 'debit');
    const { amountPaise } = order ?? payment;
    return debit && makeMissing({ source: 'shop', type: 'order.paid', at: debit.postedAt, amountPaise });
  }
  if (problem.code === 'CONFIRMED_NOT_SETTLED') {
    // The latest "paid" message is the one that decided the status.
    const paidTimes = messages.filter((one) => one.type === 'payment.paid').map((one) => Date.parse(one.occurredAt));
    if (paidTimes.length === 0) return undefined;
    const at = new Date(Math.max(...paidTimes));
    return makeMissing({ source: 'bank', type: 'bank.debit', at, amountPaise: payment.amountPaise });
  }
  if (problem.code === 'REFUND_LATE') {
    const late = refunds.find((refund) => problem.refundIds.includes(refund.refundId));
    if (!late) return undefined;
    const { refundId, dueAt, amountPaise } = late;
    return makeMissing({ source: 'bank', type: 'bank.credit', at: dueAt, amountPaise, refundId });
  }
  return undefined;
}

const makeMissing = (fields) => makeEvent({ id: fields.refundId ?? '', ...fields, missing: true });

// `id` is only for sorting. The page doesn't get it.
function makeEvent({ id, at, source, type, amountPaise, refundId = null, lineId = null, matchedBy = null, missing = false }) {
  return { id, event: { at, source, type, amountPaise, refundId, lineId, matchedBy, missing } };
}
