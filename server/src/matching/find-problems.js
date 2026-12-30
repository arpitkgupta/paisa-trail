// Finds the problems by the rules under "The six problems" in docs/api.md. Nothing here touches the database.
import * as reasons from './reasons.js';
import { isPastDue, refundDueAt } from './refund-due.js';

// `matches` and `unmatched` are what matchLines returns.
export function findProblems({ asOf, refundDueDays, orders, payments, refunds, matches, unmatched }) {
  const cases = collectCases({ orders, payments, refunds, matches });
  // A line nobody could place may be the money we're missing. Then "a person has to look" is all we can say.
  const maybeDebited = new Set(unmatched.flatMap(({ fits }) => fits.filter((fit) => !fit.refund).map((fit) => fit.payment)));
  const maybeArrived = new Set(unmatched.flatMap(({ fits }) => fits.map((fit) => fit.refund).filter(Boolean)));
  const doubleDebits = [...Map.groupBy(cases, ({ payment }) => payment.orderId).values()]
    .map(findDoubleDebit)
    .filter(Boolean);
  const ordersDebitedTwice = new Set(doubleDebits.flatMap((problem) => problem.orderIds));

  return [
    ...doubleDebits,
    ...cases.flatMap((one) => [
      // The double debit already says where that order's money is.
      ordersDebitedTwice.has(one.payment.orderId) ? null : findDebitedNotConfirmed(one),
      maybeDebited.has(one.payment) ? null : findConfirmedNotSettled(one),
      findPaymentMismatch(one),
      ...one.refunds.map((refund) => findRefundMismatch(one, refund)),
      ...one.refunds.filter(({ record }) => !maybeArrived.has(record)).map((refund) => findLateRefund(one, refund, { asOf, refundDueDays })),
    ]),
    ...unmatched.map(describeUnmatched),
  ].filter(Boolean);
}

// One case is a payment with everything that belongs to it:
//   { payment, order, debits, refunds: [{ ...refund, credits }], takenPaise, cameBackPaise }
function collectCases({ orders, payments, refunds, matches }) {
  const ordersById = new Map(orders.map((order) => [order.orderId, order]));
  const debitsOf = Map.groupBy(matches.filter((match) => !match.refund), (match) => match.payment);
  const creditsOf = Map.groupBy(matches.filter((match) => match.refund), (match) => match.refund);
  const refundsOf = Map.groupBy(refunds, (refund) => refund.paymentId);
  const linesIn = (group, key) => (group.get(key) ?? []).map((match) => match.line);

  return payments.map((payment) => {
    const debits = linesIn(debitsOf, payment);
    const itsRefunds = (refundsOf.get(payment.paymentId) ?? []).map((refund) => ({
      ...refund,
      record: refund,
      credits: linesIn(creditsOf, refund),
    }));
    return {
      payment,
      order: ordersById.get(payment.orderId),
      debits,
      refunds: itsRefunds,
      takenPaise: addUp(debits),
      cameBackPaise: addUp(itsRefunds.flatMap((refund) => refund.credits)),
    };
  });
}

const addUp = (records) => records.reduce((sum, record) => sum + record.amountPaise, 0);

// `cases` are all the tries for one order.
function findDoubleDebit(cases) {
  const debited = cases.filter((one) => one.debits.length > 0);
  const debitCount = debited.flatMap((one) => one.debits).length;
  if (debitCount < 2) return null;

  // What the shop may keep: one debit when the order is paid, nothing when it isn't. Which of the debits was given back
  // makes no difference to the customer, so the refunds of all the tries are added up.
  const isPaid = debited[0].order?.status === 'paid';
  const mayKeepPaise = isPaid ? findRightDebit(debited).amountPaise : 0;
  const extraPaise = debited.reduce((sum, one) => sum + one.takenPaise, 0) - mayKeepPaise;
  const missingPaise = extraPaise - debited.reduce((sum, one) => sum + one.cameBackPaise, 0);
  if (missingPaise <= 0) return null;
  return makeProblem('DOUBLE_DEBIT', missingPaise, reasons.doubleDebit({ debitCount, isPaid, extraPaise, missingPaise }), {
    payments: debited.map((one) => one.payment),
    refunds: debited.flatMap((one) => one.refunds),
    lines: debited.flatMap(allLines),
  });
}

// The debit that should have happened: the earliest on a paid payment, or the earliest of all when none is paid.
function findRightDebit(debited) {
  const paid = debited.filter((one) => one.payment.status === 'paid');
  const debits = (paid.length > 0 ? paid : debited).flatMap((one) => one.debits);
  return debits.reduce((first, line) => (isEarlier(line, first) ? line : first));
}

function isEarlier(a, b) {
  const difference = a.postedAt - b.postedAt;
  return difference === 0 ? a.lineId < b.lineId : difference < 0;
}

function findDebitedNotConfirmed(one) {
  const { payment, order, refunds, takenPaise, cameBackPaise } = one;
  if (order?.status === 'paid' || cameBackPaise >= takenPaise) return null;
  const reason = reasons.debitedNotConfirmed({ takenPaise, cameBackPaise, order, refunds });
  return makeProblem('DEBITED_NOT_CONFIRMED', takenPaise - cameBackPaise, reason, {
    payments: [payment],
    refunds,
    lines: allLines(one),
  });
}

function findConfirmedNotSettled({ payment, debits }) {
  if (payment.status !== 'paid' || debits.length > 0) return null;
  return makeProblem('CONFIRMED_NOT_SETTLED', payment.amountPaise, reasons.confirmedNotSettled(payment), {
    payments: [payment],
  });
}

function findPaymentMismatch({ payment, order, debits }) {
  if (payment.status !== 'paid' && debits.length === 0) return null;
  const difference = spread([payment, ...(order ? [order] : []), ...debits]);
  if (difference === 0) return null;
  return makeProblem('AMOUNT_MISMATCH', difference, reasons.paymentAmountMismatch({ order, payment, debits }), {
    payments: [payment],
    lines: debits,
  });
}

function findRefundMismatch({ payment }, refund) {
  const difference = spread([refund, ...refund.credits]);
  if (difference === 0) return null;
  return makeProblem('AMOUNT_MISMATCH', difference, reasons.refundAmountMismatch({ refund, credits: refund.credits }), {
    payments: [payment],
    refunds: [refund],
    lines: refund.credits,
  });
}

// The largest amount less the smallest.
function spread(records) {
  const amounts = records.map((record) => record.amountPaise);
  return amounts.reduce((a, b) => Math.max(a, b)) - amounts.reduce((a, b) => Math.min(a, b));
}

function findLateRefund({ payment, refunds }, refund, { asOf, refundDueDays }) {
  if (refund.credits.length > 0 || !isPastDue(refund, refundDueDays, asOf)) return null;
  // A refund that failed was tried again: the newer one is the one to follow.
  if (refund.status === 'failed' && refunds.some((other) => isNewer(other, refund))) return null;
  const reason = reasons.refundLate({ refund, dueAt: refundDueAt(refund, refundDueDays) });
  return makeProblem('REFUND_LATE', refund.amountPaise, reason, { payments: [payment], refunds: [refund] });
}

function isNewer(a, b) {
  const difference = a.createdAt - b.createdAt;
  return difference === 0 ? a.refundId > b.refundId : difference > 0;
}

function describeUnmatched({ line, fits, sameReference }) {
  const reason = reasons.unmatched({ line, fitCount: fits.length, sameReference });
  return makeProblem('UNMATCHED', line.amountPaise, reason, {
    payments: fits.map((fit) => fit.payment),
    refunds: fits.map((fit) => fit.refund).filter(Boolean),
    lines: [line],
  });
}

const allLines = ({ debits, refunds }) => [...debits, ...refunds.flatMap((refund) => refund.credits)];

function makeProblem(code, amountPaise, reason, { payments, refunds = [], lines = [] }) {
  return {
    code,
    amountPaise,
    reason,
    orderIds: idsOf(payments, 'orderId'),
    paymentIds: idsOf(payments, 'paymentId'),
    refundIds: idsOf(refunds, 'refundId'),
    lineIds: idsOf(lines, 'lineId'),
  };
}

// Each id once: two tries for one order share the order, and two payments can name the same refund.
const idsOf = (records, field) => [...new Set(records.map((record) => record[field]))].sort();
