// The sentence that explains each problem to someone on a support team.

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' });
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const money = (amountPaise) => rupees.format(amountPaise / 100);
const inWords = (count) => NUMBERS[count] ?? String(count);

const ORDER_SAYS = {
  failed: "the shop's order says the payment failed",
  pending: "the shop's order is still waiting for the payment",
};

export function debitedNotConfirmed({ takenPaise, cameBackPaise, order, refunds }) {
  const shop = order ? ORDER_SAYS[order.status] : 'the shop has no such order';
  return `The bank took ${money(takenPaise)}, but ${shop} and ${whatCameBack(cameBackPaise, refunds)}.`;
}

function whatCameBack(cameBackPaise, refunds) {
  if (cameBackPaise > 0) return `only ${money(cameBackPaise)} has come back`;
  if (refunds.length === 0) return 'nobody has asked for a refund';
  if (refunds.every((refund) => refund.status === 'failed')) return 'the refund did not go through';
  return 'the refund has not reached the bank yet';
}

export function confirmedNotSettled({ amountPaise }) {
  return `The payment company says ${money(amountPaise)} was paid, but the bank never shows that money being taken.`;
}

export function doubleDebit({ debitCount, isPaid, extraPaise, missingPaise }) {
  const times = debitCount === 2 ? 'twice' : `${inWords(debitCount)} times`;
  const what = isPaid ? `the extra ${money(extraPaise)}` : money(extraPaise);
  const missing = missingPaise === extraPaise ? what : `${money(missingPaise)} of ${what}`;
  const order = isPaid ? 'one order' : 'one order that is not paid';
  return `The bank took money ${times} for ${order}, and ${missing} has not come back.`;
}

export function paymentAmountMismatch({ order, payment, debits }) {
  const parts = [
    order && `the shop's order says ${money(order.amountPaise)}`,
    `the payment company says ${money(payment.amountPaise)}`,
    debits.length > 0 && `the bank took ${amountsOf(debits)}`,
  ].filter(Boolean);
  return `The amounts do not agree: ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}.`;
}

export function refundAmountMismatch({ refund, credits }) {
  return `The payment company says the refund is ${money(refund.amountPaise)}, but ${amountsOf(credits)} came back in the bank.`;
}

// Only the ends of the range, so that a payment with many lines still gets one short sentence.
function amountsOf(lines) {
  const amounts = lines.map((line) => line.amountPaise);
  const smallest = amounts.reduce((a, b) => Math.min(a, b));
  const largest = amounts.reduce((a, b) => Math.max(a, b));
  return smallest === largest ? money(smallest) : `amounts from ${money(smallest)} to ${money(largest)}`;
}

export function refundLate({ refund, dueAt }) {
  const due = `the money was due by ${day.format(dueAt)}`;
  return refund.status === 'failed'
    ? `The refund of ${money(refund.amountPaise)} did not go through, and ${due}.`
    : `The refund of ${money(refund.amountPaise)} has not reached the bank, and ${due}.`;
}

export function unmatched({ line, fitCount, sameReference }) {
  const isDebit = line.direction === 'debit';
  const what = isDebit ? `The bank took ${money(line.amountPaise)}` : `${money(line.amountPaise)} came back in the bank`;
  const thing = isDebit ? 'payment' : 'refund';
  return `${what}, ${whyUnclear(thing, fitCount, sameReference)}.`;
}

function whyUnclear(thing, fitCount, sameReference) {
  if (fitCount === 0) return `but no ${thing} fits it, so a person has to look`;
  if (sameReference) return `but ${inWords(fitCount)} ${thing}s have its bank reference number, so a person has to decide`;
  if (fitCount === 1) return `but the only ${thing} that fits it could also belong to another bank line, so a person has to decide`;
  return `and ${inWords(fitCount)} ${thing}s fit it equally well, so a person has to decide`;
}
