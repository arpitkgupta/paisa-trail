// What GET /problems answers: the problems of the example stories, each once, and two bank lines that fit no payment.
import { formatRupees } from '../lib/money.js';

const PAGE_SIZE = 10;

export function exampleProblems(stories, { matching, moneyAtRiskPaise }, { code, cursor }) {
  const hasProblems = matching.state === 'done' && moneyAtRiskPaise > 0;
  const all = hasProblems ? [...LINES_WITHOUT_PAYMENT, ...stories.flatMap(({ problems }) => problems)] : [];
  const once = new Map(all.map((problem) => [nameOf(problem), problem]));
  const found = [...once.values()].filter((problem) => !code || problem.code === code);
  const start = Number(cursor ?? 0);
  const end = start + PAGE_SIZE;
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
