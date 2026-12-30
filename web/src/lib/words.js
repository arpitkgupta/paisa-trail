// The API's codes in plain words. A code we don't know is shown as it is rather than hidden.

export const PROBLEMS = {
  DEBITED_NOT_CONFIRMED: {
    name: 'Money taken, order not confirmed',
    meaning: 'The bank took the money, but the order says failed or pending.',
  },
  CONFIRMED_NOT_SETTLED: {
    name: 'Marked as paid, missing at the bank',
    meaning: 'The payment company says paid, but the bank never shows it.',
  },
  DOUBLE_DEBIT: {
    name: 'Charged twice',
    meaning: 'One order, but the bank took the money two times.',
  },
  AMOUNT_MISMATCH: {
    name: "Amounts don't match",
    meaning: 'The records show different amounts for the same payment.',
  },
  REFUND_LATE: {
    name: 'Refund is late',
    meaning: "A refund is past its due date and hasn't reached the bank.",
  },
  UNMATCHED: {
    name: 'Bank line with no payment',
    meaning: "A line on the bank's statement that we can't tie to a payment. A person needs to look.",
  },
};

export const PAYMENT_STATUSES = { paid: 'Paid', failed: 'Failed', created: 'Started, no result yet' };

export const problemName = (code) => PROBLEMS[code]?.name ?? code;

export const ORDER_STATUSES = { paid: 'Paid', failed: 'Failed', pending: 'Pending' };

export const REFUND_STATUSES = { processed: 'Sent', failed: 'Failed', created: 'Requested' };

export const METHODS = { upi: 'UPI', card: 'Card', netbanking: 'Net banking' };
