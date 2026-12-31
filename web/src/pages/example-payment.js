// One stuck payment for the start page, told before anyone has a run. The page calls it an example. It has the shape
// of a real story, so the same code draws it.
const AMOUNT = 49900;
const step = (at, source, type) => ({ at: `2026-12-28T09:${at}.000Z`, source, type, amountPaise: AMOUNT, refundId: null, missing: false });

export const examplePayment = {
  matchingState: 'done',
  payment: { amountPaise: AMOUNT, status: 'failed', orderStatus: 'failed' },
  problems: [{ code: 'DEBITED_NOT_CONFIRMED', amountPaise: AMOUNT, paymentIds: [], refundIds: [], lines: [] }],
  refunds: [],
  events: [
    step('13:40', 'shop', 'order.created'),
    step('14:02', 'payment_company', 'payment.created'),
    step('14:30', 'bank', 'bank.debit'),
    step('20:11', 'payment_company', 'payment.failed'),
    step('20:15', 'shop', 'order.failed'),
  ],
};
