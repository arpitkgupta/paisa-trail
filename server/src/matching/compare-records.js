import { PROBLEM_CODES } from './codes.js';
import { findProblems } from './find-problems.js';
import { matchLines } from './match-lines.js';

// Compares a run's three records. Everything it needs comes in and everything it decided goes out: it doesn't use the
// database or the clock on the wall, so the same records always give the same answer, in whatever order they come.
//
// Times are Dates. Returns
//   matches:  [{ lineId, paymentId, refundId, matchedBy }]
//   problems: [{ code, amountPaise, reason, orderIds, paymentIds, refundIds, lineIds }]
//   moneyAtRiskPaise
export function compareRecords({ asOf, refundDueDays, orders, payments, refunds, lines }) {
  const records = {
    asOf,
    refundDueDays,
    orders,
    payments: payments.toSorted(by((payment) => payment.paymentId)),
    refunds: refunds.toSorted(by((refund) => refund.paymentId, (refund) => refund.refundId)),
    lines: lines.toSorted(by((line) => line.lineId)),
  };
  const { matches, unmatched } = matchLines(records);
  const problems = findProblems({ ...records, matches, unmatched }).toSorted(
    // The largest amount of each kind first. The ids settle the rest.
    by(
      (problem) => PROBLEM_CODES.indexOf(problem.code),
      (problem) => -problem.amountPaise,
      (problem) => [problem.paymentIds, problem.refundIds, problem.lineIds].join(' '),
    ),
  );
  return {
    matches: matches.map(({ line, payment, refund, matchedBy }) => ({
      lineId: line.lineId,
      paymentId: payment.paymentId,
      refundId: refund?.refundId ?? null,
      matchedBy,
    })),
    problems,
    moneyAtRiskPaise: addUpMoneyAtRisk(problems),
  };
}

// Compares by the first key, then by the next one when those are equal.
function by(...keys) {
  return (a, b) => {
    for (const key of keys) {
      const [keyA, keyB] = [key(a), key(b)];
      if (keyA !== keyB) return keyA < keyB ? -1 : 1;
    }
    return 0;
  };
}

// An order counts once, at its largest problem: two problems of one order are usually about the same money.
// An unmatched line has no order we're sure of, so each one counts.
function addUpMoneyAtRisk(problems) {
  const largestByOrder = new Map();
  let total = 0;
  for (const { code, amountPaise, orderIds } of problems) {
    if (code === 'UNMATCHED') {
      total += amountPaise;
    } else {
      largestByOrder.set(orderIds[0], Math.max(amountPaise, largestByOrder.get(orderIds[0]) ?? 0));
    }
  }
  for (const amountPaise of largestByOrder.values()) total += amountPaise;
  return total;
}
