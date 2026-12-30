// Things that look like a problem and aren't. If the engine raises an alarm for one of these, the alarm is wrong.
import { DAY, HOUR, MINUTE, SECOND } from './time.js';
import { HISTORY_DAYS } from './options.js';
import {
  attemptTimes, daysAgo, payNormally, refundArrivesOnTime, refundAskedAt, refundInFull,
} from './journeys.js';

const longEnoughAgoToRefund = (world) => daysAgo(world, world.options.refundDueDays + 6, HISTORY_DAYS);

// Looks like REFUND_LATE: the money isn't back, but there is still time.
const refundNotDueYet = {
  payments: 1,
  make(world) {
    const { book, random, options } = world;
    const askedAt = options.asOfTime - random.whole(HOUR, options.refundDueTime - HOUR);
    const { payment } = payNormally(world, askedAt - random.whole(HOUR, 3 * DAY));
    const refund = book.newRefund(payment);
    book.addMessage('refund.created', askedAt, payment, refund);
    if (random.chance(0.5)) {
      book.addMessage('refund.processed', random.whole(askedAt + MINUTE, options.asOfTime), payment, refund);
    }
  },
};

// Looks like REFUND_LATE: it took too long, but the money is back now.
const refundCameLate = {
  payments: 1,
  make(world) {
    const { random, options } = world;
    const { payment, times } = payNormally(world, longEnoughAgoToRefund(world));
    const askedAt = refundAskedAt(world, times.answered);
    refundInFull(world, payment, askedAt, askedAt + options.refundDueTime + random.whole(HOUR, 2 * DAY));
  },
};

// Looks like AMOUNT_MISMATCH: the shop gave back only a part, on purpose.
const partRefunded = {
  payments: 1,
  make(world) {
    const { payment, times } = payNormally(world, longEnoughAgoToRefund(world));
    const askedAt = refundAskedAt(world, times.answered);
    const part = Math.floor((payment.amountPaise * world.random.whole(10, 90)) / 100);
    refundInFull(world, payment, askedAt, refundArrivesOnTime(world, askedAt), part);
  },
};

// Looks like DEBITED_NOT_CONFIRMED: the bank took the money for a failed order, but it has come back.
const failedAndGivenBack = {
  payments: 1,
  make(world) {
    const { book } = world;
    const times = attemptTimes(world, longEnoughAgoToRefund(world));
    const order = book.addOrder({
      amountPaise: book.amounts.ordinary(),
      status: 'failed',
      createdAt: times.start,
      updatedAt: times.orderUpdated,
    });
    const payment = book.newPayment(order);
    book.addMessage('payment.created', times.start, payment);
    book.addBankLine('debit', times.debited, payment);
    book.addMessage('payment.failed', times.answered, payment);
    const askedAt = refundAskedAt(world, times.answered);
    refundInFull(world, payment, askedAt, refundArrivesOnTime(world, askedAt));
  },
};

// Looks stuck: the customer started paying a few minutes before asOf, and no money has moved.
const stillPaying = {
  payments: 1,
  make(world) {
    const { book, random, options } = world;
    const start = options.asOfTime - random.whole(10, 600) * SECOND;
    const amountPaise = book.amounts.ordinary();
    const order = book.addOrder({ amountPaise, status: 'pending', createdAt: start, updatedAt: start });
    book.addMessage('payment.created', start, book.newPayment(order, { bankReference: null }));
  },
};

// The payment company said failed, then corrected itself. The shop and the bank agree it's paid.
const failedThenPaid = {
  payments: 1,
  make(world) {
    const { book, random } = world;
    const times = attemptTimes(world, daysAgo(world, 1, HISTORY_DAYS));
    const correctedAt = times.answered + random.whole(1, 30) * MINUTE;
    const order = book.addOrder({
      amountPaise: book.amounts.ordinary(),
      status: 'paid',
      createdAt: times.start,
      updatedAt: correctedAt + SECOND,
    });
    const payment = book.newPayment(order);
    book.addMessage('payment.created', times.start, payment);
    book.addBankLine('debit', times.debited, payment);
    book.addMessage('payment.failed', times.answered, { ...payment, bankReference: null });
    book.addMessage('payment.paid', correctedAt, payment);
  },
};

// Looks like CONFIRMED_NOT_SETTLED and UNMATCHED: all is well, but the payment company has no bank reference,
// so only the amount and the time tie the payment to its bank line.
const paidWithoutReference = {
  payments: 1,
  make(world) {
    const { book } = world;
    const times = attemptTimes(world, daysAgo(world, 1, HISTORY_DAYS));
    const amountPaise = book.amounts.onlyOnce();
    const order = book.addOrder({
      amountPaise,
      status: 'paid',
      createdAt: times.start,
      updatedAt: times.orderUpdated,
    });
    const payment = book.newPayment(order, { bankReference: null });
    book.addMessage('payment.created', times.start, payment);
    book.addBankLine('debit', times.debited, { amountPaise, bankReference: book.newBankReference() });
    book.addMessage('payment.paid', times.answered, payment);
  },
};

// Looks like DOUBLE_DEBIT: two debits of one amount in one minute, but they are two customers with an order each.
const twoCustomersSameAmount = {
  payments: 2,
  make(world) {
    const start = daysAgo(world, 1, HISTORY_DAYS);
    const { order } = payNormally(world, start);
    payNormally(world, start + world.random.whole(0, 60) * SECOND, order.amountPaise);
  },
};

export const LOOK_ALIKES = [
  refundNotDueYet,
  refundCameLate,
  partRefunded,
  failedAndGivenBack,
  stillPaying,
  failedThenPaid,
  paidWithoutReference,
  twoCustomersSameAmount,
];
