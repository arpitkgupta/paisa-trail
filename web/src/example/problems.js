// What GET /problems answers: the problems of the example stories, each once, and two bank entries that fit no payment.
import { formatRupees } from '../lib/money.js';

const PAGE_SIZE = 10;

export function exampleProblems(stories, { matching, moneyAtRiskPaise, problems: totals }, { code, cursor, limit = PAGE_SIZE }) {
  const hasProblems = matching.state === 'done' && moneyAtRiskPaise > 0;
  const all = hasProblems ? [...LINES_WITHOUT_PAYMENT, ...stories.flatMap(({ problems }) => problems)] : [];
  const once = new Map(all.map((problem) => [nameOf(problem), problem]));
  // As many of each kind as the summary says, so the pages agree.
  const found = totals
    .filter((total) => !code || total.code === code)
    .flatMap((total) => [...once.values()].filter((problem) => problem.code === total.code).slice(0, total.count));
  const start = Number(cursor ?? 0);
  const end = start + Number(limit);
  return { problems: found.slice(start, end), nextCursor: end < found.length ? String(end) : null };
}

// A problem about two payments is in both of their stories.
function nameOf({ code, paymentIds, lines }) {
  return [code, ...paymentIds, ...lines.map(({ lineId }) => lineId)].join(' ');
}

const LINES_WITHOUT_PAYMENT = [
  makeProblem('debit', 75050, '636300990011', 'The bank took', 'No payment fits it.'),
  makeProblem('credit', 120000, null, 'The bank returned', 'No refund fits it.'),
];

function makeProblem(direction, amountPaise, bankReference, did, why) {
  return {
    code: 'UNMATCHED',
    amountPaise,
    reason: `${did} ${formatRupees(amountPaise)}. ${why}`,
    orderIds: [],
    paymentIds: [],
    refundIds: [],
    lines: [{ lineId: `line_alone${direction}`, direction, amountPaise, bankReference, postedAt: '2026-12-27T06:30:00.000Z' }],
  };
}
