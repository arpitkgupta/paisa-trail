// A made-up payment list in the shape agreed in docs/api.md. It doesn't add up to the example summary.
const PAGE_SIZE = 50;
const LAST_START = Date.parse('2026-12-29T18:20:00.000Z');

// Each kind: [payment, order, refund, problems]. They repeat down the list.
const KINDS = [
  ['paid', 'paid', null, []],
  ['failed', 'failed', 'created', ['DEBITED_NOT_CONFIRMED', 'REFUND_LATE']],
  ['paid', 'paid', null, []],
  ['paid', 'pending', null, ['DEBITED_NOT_CONFIRMED']],
  ['failed', 'failed', null, []],
  ['paid', 'paid', 'processed', []],
  ['created', 'pending', null, []],
  ['paid', 'paid', null, ['CONFIRMED_NOT_SETTLED']],
  ['paid', 'paid', 'failed', ['DOUBLE_DEBIT']],
  ['paid', null, null, ['AMOUNT_MISMATCH']],
];
const METHODS = ['upi', 'upi', 'card', 'upi', 'netbanking'];

function makePayment(index, runId, isChecked) {
  const [status, orderStatus, refundStatus, problems] = KINDS[index % KINDS.length];
  const startedAt = new Date(LAST_START - index * 7 * 60000);
  const isHuge = runId === 'run_huge01';
  const number = String(9000 - index).padStart(isHuge ? 32 : 8, '0');
  return {
    paymentId: `pay_${number}`,
    orderId: `ord_${number}`,
    amountPaise: isHuge ? 1000000000 : 9900 + ((index * 73129) % 900000),
    method: METHODS[index % METHODS.length],
    status,
    orderStatus,
    refundStatus,
    problems: isChecked ? problems : [],
    startedAt: startedAt.toISOString(),
    updatedAt: new Date(startedAt.getTime() + 95000).toISOString(),
  };
}

export function examplePage(runId, summary, { status, problem, q, cursor }) {
  const isChecked = summary.matching.state === 'done' && summary.moneyAtRiskPaise > 0;
  const all = Array.from({ length: Math.min(summary.payments.count, 230) }, (_, index) =>
    makePayment(index, runId, isChecked),
  );
  const found = all.filter(
    (payment) =>
      (!status || payment.status === status) &&
      (!problem || payment.problems.includes(problem)) &&
      (!q || payment.paymentId === q || payment.orderId === q),
  );
  const start = Number(cursor ?? 0);
  const end = start + PAGE_SIZE;
  return { payments: found.slice(start, end), nextCursor: end < found.length ? String(end) : null };
}
