// The book collects the three records while customers "shop": the shop's orders, the payment company's messages and the
// bank's lines. It fills in ids and references, so the code that describes a customer only says what happened and when.
import { createAmounts } from './amounts.js';

export function createBook(random) {
  const orders = [];
  const messages = [];
  const bankLines = [];
  const usedTexts = new Set();
  const isoTime = (milliseconds) => new Date(milliseconds).toISOString();

  function neverRepeated(makeText) {
    let text;
    do {
      text = makeText();
    } while (usedTexts.has(text));
    usedTexts.add(text);
    return text;
  }

  const newId = (prefix) => neverRepeated(() => `${prefix}_${random.letters(10)}`);
  const newBankReference = () => neverRepeated(() => random.digits(12));

  function addOrder({ amountPaise, status, createdAt, updatedAt }) {
    const order = {
      orderId: newId('ord'),
      amountPaise,
      status,
      createdAt: isoTime(createdAt),
      updatedAt: isoTime(updatedAt),
    };
    orders.push(order);
    return order;
  }

  function newPayment(order, { amountPaise = order.amountPaise, bankReference = newBankReference() } = {}) {
    return {
      paymentId: newId('pay'),
      orderId: order.orderId,
      amountPaise,
      method: random.pick(['upi', 'upi', 'upi', 'card', 'netbanking']),
      bankReference,
    };
  }

  function newRefund(payment, amountPaise = payment.amountPaise) {
    return { refundId: newId('rfd'), amountPaise, bankReference: newBankReference() };
  }

  // The message holds copies, so a later change to a payment can't reach back into it.
  function addMessage(type, occurredAt, payment, refund = null) {
    messages.push({
      eventId: newId('evt'),
      type,
      occurredAt: isoTime(occurredAt),
      // A bank gives its reference only once it has moved the money.
      payment: type === 'payment.created' ? { ...payment, bankReference: null } : { ...payment },
      refund: refund && (type === 'refund.processed' ? { ...refund } : { ...refund, bankReference: null }),
    });
  }

  function addBankLine(direction, postedAt, { amountPaise, bankReference }) {
    const line = { lineId: newId('line'), direction, amountPaise, bankReference, postedAt: isoTime(postedAt) };
    bankLines.push(line);
    return line;
  }

  return {
    amounts: createAmounts(random),
    newBankReference,
    addOrder,
    newPayment,
    newRefund,
    addMessage,
    addBankLine,
    records: { orders, messages, bankLines },
  };
}
