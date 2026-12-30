// Small valid examples. A test changes only the part it is about.
export const RUN_ID = 'run_0123456789abcdef0123456789abcdef';
export const OTHER_RUN_ID = 'run_ffffffffffffffffffffffffffffffff';

export async function addRun(pool, id = RUN_ID, label = 'test run') {
  await pool.query('INSERT INTO runs (id, label, as_of) VALUES (?, ?, ?)', [id, label, new Date('2026-12-30T00:00:00Z')]);
}

export function paymentMessage(changes = {}) {
  return {
    eventId: 'evt_Qm81LzT4',
    runId: RUN_ID,
    type: 'payment.paid',
    occurredAt: '2026-12-28T09:14:31.000Z',
    payment: {
      paymentId: 'pay_9sXb3Rk1',
      orderId: 'ord_7Kd02mQx',
      amountPaise: 49900,
      method: 'upi',
      bankReference: '636312345678',
    },
    refund: null,
    ...changes,
  };
}

export const refund = (changes = {}) => ({
  refundId: 'rfd_Ha20cVn7',
  amountPaise: 49900,
  bankReference: null,
  ...changes,
});

export function order(changes = {}) {
  return {
    orderId: 'ord_7Kd02mQx',
    amountPaise: 49900,
    status: 'failed',
    createdAt: '2026-12-28T09:14:02.000Z',
    updatedAt: '2026-12-28T09:19:02.000Z',
    ...changes,
  };
}

export function bankLine(changes = {}) {
  return {
    lineId: 'line_c4Wn8Zp2',
    direction: 'debit',
    amountPaise: 49900,
    bankReference: '636312345678',
    postedAt: '2026-12-28T09:14:30.000Z',
    ...changes,
  };
}
