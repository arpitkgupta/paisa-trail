// The six problems, planted on purpose. Each code has a few ways it can happen, used in turn.
// `make` writes the records in the book and returns what the right answer is.
import { DAY, HOUR, SECOND } from './time.js';
import { HISTORY_DAYS } from './options.js';
import { attemptTimes, daysAgo, failed, payNormally } from './journeys.js';

const recently = (world) => daysAgo(world, 1, HISTORY_DAYS);

// --- DEBITED_NOT_CONFIRMED: the bank took the money, the order says failed or pending. Amount: the debit. ---

// The payment company never heard back from the bank, so it has no reference and calls the payment failed.
const companySaysFailed = {
  payments: 1,
  make(world) {
    const { order, payment, times } = failed.make(world, recently(world), world.book.amounts.onlyOnce());
    const line = debitUnknownToCompany(world, times.debited, order.amountPaise);
    return { amountPaise: line.amountPaise, orders: [order], payments: [payment], lines: [line] };
  },
};

// The payment company never said how it ended.
const noFinalMessage = {
  payments: 1,
  make(world) {
    const { book } = world;
    const times = attemptTimes(world, recently(world));
    const amountPaise = book.amounts.onlyOnce();
    const order = book.addOrder({ amountPaise, status: 'pending', createdAt: times.start, updatedAt: times.start });
    const payment = book.newPayment(order, { bankReference: null });
    book.addMessage('payment.created', times.start, payment);
    const line = debitUnknownToCompany(world, times.debited, amountPaise);
    return { amountPaise, orders: [order], payments: [payment], lines: [line] };
  },
};

// The payment company knows it's paid. The shop missed that.
const shopMissedIt = {
  payments: 1,
  make(world) {
    const { book, random } = world;
    const times = attemptTimes(world, recently(world));
    const order = book.addOrder({
      amountPaise: book.amounts.ordinary(),
      status: random.pick(['pending', 'failed']),
      createdAt: times.start,
      updatedAt: times.orderUpdated,
    });
    const payment = book.newPayment(order);
    book.addMessage('payment.created', times.start, payment);
    const line = book.addBankLine('debit', times.debited, payment);
    book.addMessage('payment.paid', times.answered, payment);
    return { amountPaise: line.amountPaise, orders: [order], payments: [payment], lines: [line] };
  },
};

// A refund was asked for and isn't due yet, but the money is still away from the customer.
const refundOnlyAskedFor = {
  payments: 1,
  make(world) {
    const { book, random, options } = world;
    const askedAt = options.asOfTime - random.whole(HOUR, options.refundDueTime - HOUR);
    const start = askedAt - random.whole(HOUR, DAY);
    const { order, payment, times } = failed.make(world, start, book.amounts.onlyOnce());
    const line = debitUnknownToCompany(world, times.debited, order.amountPaise);
    const refund = book.newRefund(payment);
    book.addMessage('refund.created', askedAt, payment, refund);
    return { amountPaise: line.amountPaise, orders: [order], payments: [payment], refunds: [refund], lines: [line] };
  },
};

function debitUnknownToCompany({ book }, postedAt, amountPaise) {
  return book.addBankLine('debit', postedAt, { amountPaise, bankReference: book.newBankReference() });
}

// --- CONFIRMED_NOT_SETTLED: the payment company says paid, the bank never shows it. Amount: the payment. ---

const bankNeverShowsIt = {
  payments: 1,
  make(world) {
    const { book } = world;
    const times = attemptTimes(world, recently(world));
    const order = book.addOrder({
      amountPaise: book.amounts.ordinary(),
      status: 'paid',
      createdAt: times.start,
      updatedAt: times.orderUpdated,
    });
    const payment = book.newPayment(order);
    book.addMessage('payment.created', times.start, payment);
    book.addMessage('payment.paid', times.answered, payment);
    return { amountPaise: payment.amountPaise, orders: [order], payments: [payment] };
  },
};

// --- DOUBLE_DEBIT: one order, two bank debits. Amount: the extra debit. ---

// The customer pressed pay again and both went through.
const paidTwice = {
  payments: 2,
  make(world) {
    const { book, random } = world;
    const first = payNormally(world, recently(world));
    const again = attemptTimes(world, first.times.answered + random.whole(10, 300) * SECOND);
    const second = book.newPayment(first.order);
    book.addMessage('payment.created', again.start, second);
    const secondLine = book.addBankLine('debit', again.debited, second);
    book.addMessage('payment.paid', again.answered, second);
    return {
      amountPaise: secondLine.amountPaise,
      orders: [first.order],
      payments: [first.payment, second],
      lines: [first.line, secondLine],
    };
  },
};

// The first try was reported as failed but the bank had taken the money. The second try worked.
const failedTryAlsoDebited = {
  payments: 2,
  make(world) {
    const { book, random } = world;
    const first = attemptTimes(world, recently(world));
    const again = attemptTimes(world, first.answered + random.whole(30, 300) * SECOND);
    const order = book.addOrder({
      amountPaise: book.amounts.onlyOnce(),
      status: 'paid',
      createdAt: first.start,
      updatedAt: again.orderUpdated,
    });
    const failedPayment = book.newPayment(order, { bankReference: null });
    book.addMessage('payment.created', first.start, failedPayment);
    const extraLine = debitUnknownToCompany(world, first.debited, order.amountPaise);
    book.addMessage('payment.failed', first.answered, failedPayment);
    const paidPayment = book.newPayment(order);
    book.addMessage('payment.created', again.start, paidPayment);
    const line = book.addBankLine('debit', again.debited, paidPayment);
    book.addMessage('payment.paid', again.answered, paidPayment);
    return {
      amountPaise: extraLine.amountPaise,
      orders: [order],
      payments: [failedPayment, paidPayment],
      lines: [extraLine, line],
    };
  },
};

// --- AMOUNT_MISMATCH: the records show different amounts. Amount: only the difference. ---

// Up to a fifth of the amount, and at least ₹1.
const smallDifference = ({ random }, amountPaise) =>
  Math.max(100, Math.floor((amountPaise * random.whole(1, 20)) / 100)) * random.pick([1, -1]);

const wrongAmount = ({ wrongAtBank }) => ({
  payments: 1,
  make(world) {
    const { book } = world;
    const times = attemptTimes(world, recently(world));
    const orderAmount = book.amounts.ordinary();
    const difference = smallDifference(world, orderAmount);
    const wrong = orderAmount + difference;
    const order = book.addOrder({
      amountPaise: orderAmount,
      status: 'paid',
      createdAt: times.start,
      updatedAt: times.orderUpdated,
    });
    const payment = book.newPayment(order, { amountPaise: wrongAtBank ? orderAmount : wrong });
    book.addMessage('payment.created', times.start, payment);
    const line = book.addBankLine('debit', times.debited, { ...payment, amountPaise: wrong });
    book.addMessage('payment.paid', times.answered, payment);
    return { amountPaise: Math.abs(difference), orders: [order], payments: [payment], lines: [line] };
  },
});

// --- REFUND_LATE: a refund is past its due date and not in the bank. Amount: the refund. ---

const lateRefund = ({ lastMessage }) => ({
  payments: 1,
  make(world) {
    const { book, random, options } = world;
    const askedAt = options.asOfTime - options.refundDueTime - random.whole(HOUR, 10 * DAY);
    const { order, payment } = payNormally(world, askedAt - random.whole(HOUR, 3 * DAY));
    const refund = book.newRefund(payment);
    book.addMessage('refund.created', askedAt, payment, refund);
    if (lastMessage) book.addMessage(lastMessage, askedAt + random.whole(HOUR, DAY - HOUR), payment, refund);
    return { amountPaise: refund.amountPaise, orders: [order], payments: [payment], refunds: [refund] };
  },
});

// --- UNMATCHED: a bank line we can't tie to a payment. Amount: the line. ---

// Two failed payments of the same amount at the same time, and one debit. It could belong to either.
const twoPossiblePayments = {
  payments: 2,
  make(world) {
    const { random, book } = world;
    const start = recently(world);
    const amountPaise = book.amounts.onlyOnce();
    const one = failed.make(world, start, amountPaise);
    const other = failed.make(world, start + random.whole(0, 60) * SECOND, amountPaise);
    const line = debitUnknownToCompany(world, one.times.debited, amountPaise);
    return { amountPaise, orders: [one.order, other.order], payments: [one.payment, other.payment], lines: [line] };
  },
};

const noPaymentAtAll = {
  payments: 0,
  make(world) {
    const { book, random } = world;
    const line = book.addBankLine(random.pick(['debit', 'credit']), recently(world), {
      amountPaise: book.amounts.onlyOnce(),
      bankReference: random.pick([null, book.newBankReference()]),
    });
    return { amountPaise: line.amountPaise, lines: [line] };
  },
};

// A failed payment has the same amount, but it was a week earlier. The answer names only the line.
const rightAmountWrongWeek = {
  payments: 1,
  make(world) {
    const { times, order } = failed.make(world, daysAgo(world, 8, HISTORY_DAYS), world.book.amounts.onlyOnce());
    const line = debitUnknownToCompany(world, times.debited + 7 * DAY, order.amountPaise);
    return { amountPaise: line.amountPaise, lines: [line] };
  },
};

// In the order of docs/api.md.
export const PROBLEMS = {
  DEBITED_NOT_CONFIRMED: [companySaysFailed, noFinalMessage, shopMissedIt, refundOnlyAskedFor],
  CONFIRMED_NOT_SETTLED: [bankNeverShowsIt],
  DOUBLE_DEBIT: [paidTwice, failedTryAlsoDebited],
  AMOUNT_MISMATCH: [wrongAmount({ wrongAtBank: true }), wrongAmount({ wrongAtBank: false })],
  REFUND_LATE: [
    lateRefund({ lastMessage: null }),
    lateRefund({ lastMessage: 'refund.processed' }),
    lateRefund({ lastMessage: 'refund.failed' }),
  ],
  UNMATCHED: [twoPossiblePayments, noPaymentAtAll, rightAmountWrongWeek],
};
