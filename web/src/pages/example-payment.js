// One stuck payment for the start page, told before anyone has a run. The page calls it an example.
const AMOUNT = 49900;
const step = (at, source, type, missing = false) => ({
  at: `2026-12-28T09:${at}.000Z`,
  source,
  type,
  amountPaise: AMOUNT,
  refundId: null,
  lineId: null,
  matchedBy: null,
  missing,
});

export const examplePayment = {
  payment: { amountPaise: AMOUNT },
  refunds: [],
  events: [
    step('13:40', 'shop', 'order.created'),
    step('14:02', 'payment_company', 'payment.created'),
    step('14:30', 'bank', 'bank.debit'),
    step('14:30', 'shop', 'order.paid', true),
    step('20:11', 'payment_company', 'payment.failed'),
    step('20:15', 'shop', 'order.failed'),
  ],
};
