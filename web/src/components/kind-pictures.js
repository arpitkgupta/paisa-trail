// What each kind of problem looks like, as small pictures. The fields are explained in payment/picture.js.
const marks = (...three) => three.map((mark) => ({ mark }));

export const KIND_PICTURES = {
  DEBITED_NOT_CONFIRMED: { line: { from: 0, to: 1.5 }, second: null, records: marks('ok', 'bad', 'bad') },
  CONFIRMED_NOT_SETTLED: { line: { from: 1.5, to: 3, isClaim: true }, second: null, records: marks('missing', 'ok', 'ok') },
  DOUBLE_DEBIT: { line: { from: 0, to: 3 }, second: { path: [1, 1.5, 2] }, records: marks('ok', 'ok', 'ok') },
  AMOUNT_MISMATCH: { line: { from: 0, to: 3 }, second: null, records: marks('bad', 'ok', 'ok') },
  REFUND_LATE: { line: { from: 0, to: 3 }, second: { path: [2, 1.5, 1], isRefund: true }, records: marks('bad', 'ok', 'ok') },
  UNMATCHED: { line: { from: 0, to: 1.5 }, second: null, records: marks('ok', 'silent', 'silent') },
};
