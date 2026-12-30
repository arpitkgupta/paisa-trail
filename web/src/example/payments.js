// The example payment list, with the filters and pages of docs/api.md.
const PAGE_SIZE = 50;

export function examplePage(stories, { status, problem, q, cursor }) {
  const found = stories
    .map(({ payment }) => withoutReference(payment))
    .filter(
      (payment) =>
        (!status || payment.status === status) &&
        (!problem || payment.problems.includes(problem)) &&
        (!q || payment.paymentId === q || payment.orderId === q),
    );
  const start = Number(cursor ?? 0);
  const end = start + PAGE_SIZE;
  return { payments: found.slice(start, end), nextCursor: end < found.length ? String(end) : null };
}

// Only the story has it.
function withoutReference(payment) {
  return Object.fromEntries(Object.entries(payment).filter(([name]) => name !== 'bankReference'));
}
