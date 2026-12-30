// While messages arrive, a payment can move between pages and come back a second time. It keeps its place in the
// list and takes the newer details, so nobody sees one payment twice.
export function addPage(payments, nextPage) {
  const newer = new Map(nextPage.map((payment) => [payment.paymentId, payment]));
  const known = new Set(payments.map((payment) => payment.paymentId));
  return [
    ...payments.map((payment) => newer.get(payment.paymentId) ?? payment),
    ...nextPage.filter((payment) => !known.has(payment.paymentId)),
  ];
}
