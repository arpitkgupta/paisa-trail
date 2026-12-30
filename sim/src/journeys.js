// What ordinary customers do. Each journey says how many payments it makes, and `make` writes it in the book.
// Nothing here is a problem: whatever happened, the three records agree.
import { DAY, HOUR, MINUTE, SECOND } from './time.js';
import { HISTORY_DAYS } from './options.js';

// A moment between two numbers of days before asOf, on a whole second.
export function daysAgo({ random, options }, min, max) {
  return options.asOfTime - random.whole((min * DAY) / SECOND, (max * DAY) / SECOND) * SECOND;
}

// The steps of one payment attempt, a few seconds apart.
export function attemptTimes({ random }, start) {
  const debited = start + random.whole(5, 40) * SECOND;
  const answered = debited + random.whole(1, 20) * SECOND;
  const orderUpdated = answered + random.whole(1, 5) * SECOND;
  return { start, debited, answered, orderUpdated };
}

// An order that was paid with no trouble. Refunds and several problems start from this.
export function payNormally(world, start, amountPaise = world.book.amounts.ordinary()) {
  const { book } = world;
  const times = attemptTimes(world, start);
  const order = book.addOrder({ amountPaise, status: 'paid', createdAt: start, updatedAt: times.orderUpdated });
  const payment = book.newPayment(order);
  book.addMessage('payment.created', times.start, payment);
  const line = book.addBankLine('debit', times.debited, payment);
  book.addMessage('payment.paid', times.answered, payment);
  return { order, payment, line, times };
}

// A refund that was asked for, sent, and has reached the bank, all before `arrivesBy`.
export function refundInFull(world, payment, askedAt, arrivesAt, amountPaise = payment.amountPaise) {
  const { book, random } = world;
  const refund = book.newRefund(payment, amountPaise);
  book.addMessage('refund.created', askedAt, payment, refund);
  book.addMessage('refund.processed', random.whole(askedAt + HOUR, arrivesAt - HOUR), payment, refund);
  book.addBankLine('credit', arrivesAt, refund);
  return refund;
}

// Customers ask for their money back some hours or days after paying.
export const refundAskedAt = ({ random }, paidAt) => paidAt + random.whole(HOUR, 3 * DAY);

export const refundArrivesOnTime = ({ random, options }, askedAt) =>
  askedAt + random.whole(DAY / 2, options.refundDueTime - HOUR);

const paid = {
  payments: 1,
  make: (world) => payNormally(world, daysAgo(world, 1, HISTORY_DAYS)),
};

export const failed = {
  payments: 1,
  make(world, start = daysAgo(world, 1, HISTORY_DAYS), amountPaise = world.book.amounts.ordinary()) {
    const { book } = world;
    const times = attemptTimes(world, start);
    const order = book.addOrder({ amountPaise, status: 'failed', createdAt: start, updatedAt: times.orderUpdated });
    const payment = book.newPayment(order, { bankReference: null });
    book.addMessage('payment.created', times.start, payment);
    book.addMessage('payment.failed', times.answered, payment);
    return { order, payment, times };
  },
};

// The customer closed the page before paying. The order stays pending and no money moves.
const abandoned = {
  payments: 1,
  make(world) {
    const { book } = world;
    const start = daysAgo(world, 1, HISTORY_DAYS);
    const amountPaise = book.amounts.ordinary();
    const order = book.addOrder({ amountPaise, status: 'pending', createdAt: start, updatedAt: start });
    book.addMessage('payment.created', start, book.newPayment(order, { bankReference: null }));
  },
};

// The first try failed and took no money. The second one worked.
const failedThenTriedAgain = {
  payments: 2,
  make(world) {
    const { book, random } = world;
    const start = daysAgo(world, 1, HISTORY_DAYS);
    const first = attemptTimes(world, start);
    const second = attemptTimes(world, first.answered + random.whole(1, 10) * MINUTE);
    const order = book.addOrder({
      amountPaise: book.amounts.ordinary(),
      status: 'paid',
      createdAt: start,
      updatedAt: second.orderUpdated,
    });
    const failedPayment = book.newPayment(order, { bankReference: null });
    book.addMessage('payment.created', first.start, failedPayment);
    book.addMessage('payment.failed', first.answered, failedPayment);
    const paidPayment = book.newPayment(order);
    book.addMessage('payment.created', second.start, paidPayment);
    book.addBankLine('debit', second.debited, paidPayment);
    book.addMessage('payment.paid', second.answered, paidPayment);
  },
};

const refundedOnTime = {
  payments: 1,
  make(world) {
    const start = daysAgo(world, world.options.refundDueDays + 4, HISTORY_DAYS);
    const { payment, times } = payNormally(world, start);
    const askedAt = refundAskedAt(world, times.answered);
    refundInFull(world, payment, askedAt, refundArrivesOnTime(world, askedAt));
  },
};

// Out of every 100 ordinary journeys. The shares are made up to look like a small shop; they aren't measured from one.
const SHARES = [
  [paid, 80],
  [failed, 10],
  [abandoned, 2],
  [failedThenTriedAgain, 4],
  [refundedOnTime, 4],
];
const HUNDRED = SHARES.flatMap(([journey, share]) => Array(share).fill(journey));

export function pickOrdinaryJourney(random, paymentsLeft) {
  const journey = random.pick(HUNDRED);
  return journey.payments <= paymentsLeft ? journey : paid;
}
