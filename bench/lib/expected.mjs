// A second, independent reading of the simulated messages: what each payment, refund and account must end as. Written
// from docs/api.md, not from the server's code, so one mistake can't hide in both.

// Best first. The first type a payment or refund has a message of decides how it stands.
const PAYMENT_ENDS = { 'payment.paid': 'paid', 'payment.failed': 'failed', 'payment.created': 'created' };
const REFUND_ENDS = { 'refund.processed': 'processed', 'refund.failed': 'failed', 'refund.created': 'created' };

export function readMessagesIndependently(messages) {
  const payments = [];
  const refunds = [];
  for (const [paymentId, own] of Map.groupBy(messages, (m) => m.payment.paymentId)) {
    payments.push({ paymentId, ...decide(own, PAYMENT_ENDS, 'payment'), ...span(own, 'startedAt') });
    const aboutRefunds = own.filter((m) => m.refund !== null);
    for (const [refundId, ofRefund] of Map.groupBy(aboutRefunds, (m) => m.refund.refundId)) {
      refunds.push({ paymentId, refundId, ...decide(ofRefund, REFUND_ENDS, 'refund'), ...span(ofRefund, 'createdAt') });
    }
  }
  return { payments, refunds };
}

// The simulator writes every time in one form, so here they sort correctly as text.
const newestFirst = (a, b) => (a.occurredAt + a.eventId < b.occurredAt + b.eventId ? 1 : -1);

function decide(messages, ends, part) {
  const type = Object.keys(ends).find((name) => messages.some((m) => m.type === name));
  const candidates = type ? messages.filter((m) => m.type === type) : messages;
  return { ...candidates.toSorted(newestFirst)[0][part], status: ends[type] ?? 'created' };
}

function span(messages, firstName) {
  const times = messages.map((m) => m.occurredAt).toSorted();
  return { [firstName]: times[0], updatedAt: times.at(-1) };
}

// Where the money must be in the end: "<payment> <refund or nothing> <account>" to paise.
export function expectedBalances({ payments, refunds }) {
  const balances = new Map();
  const move = (paymentId, refundId, from, to, amountPaise) => {
    balances.set(`${paymentId} ${refundId} ${from}`, -amountPaise);
    balances.set(`${paymentId} ${refundId} ${to}`, amountPaise);
  };
  for (const { paymentId, status, amountPaise } of payments) {
    if (status === 'paid') move(paymentId, '', 'customer', 'payment_company', amountPaise);
  }
  for (const { paymentId, refundId, status, amountPaise } of refunds) {
    if (status === 'created') move(paymentId, refundId, 'payment_company', 'on_the_way_back', amountPaise);
    if (status === 'processed') move(paymentId, refundId, 'payment_company', 'customer', amountPaise);
  }
  return balances;
}
