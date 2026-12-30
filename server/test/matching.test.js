// The rules under "Matching" and "The six problems" in docs/api.md, one example at a time. No database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareRecords } from '../src/matching/compare-records.js';
import { matchLines } from '../src/matching/match-lines.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// Short names keep the examples readable: payment('a') is pay_a, for order ord_a.
const at = (ms) => new Date(START + ms);
const payment = (name, changes = {}) => ({
  paymentId: `pay_${name}`,
  orderId: `ord_${name}`,
  amountPaise: 49900,
  bankReference: null,
  status: 'paid',
  startedAt: at(0),
  ...changes,
});
const refund = (name, paymentName, changes = {}) => ({
  refundId: `rfd_${name}`,
  paymentId: `pay_${paymentName}`,
  amountPaise: 49900,
  bankReference: null,
  status: 'processed',
  createdAt: at(HOUR),
  ...changes,
});
const debit = (name, changes = {}) => ({
  lineId: `line_${name}`,
  direction: 'debit',
  amountPaise: 49900,
  bankReference: null,
  postedAt: at(MINUTE),
  ...changes,
});
const credit = (name, changes = {}) => debit(name, { direction: 'credit', postedAt: at(2 * HOUR), ...changes });

// What matchLines decided, as text: "line_1 is pay_a by reference" or "line_1 could be pay_a, pay_b".
function decisions({ payments = [], refunds = [], lines = [] }) {
  const { matches, unmatched } = matchLines({ payments, refunds, lines });
  const nameOf = (owner) => (owner.refund ? `${owner.refund.refundId} of ${owner.payment.paymentId}` : owner.payment.paymentId);
  return [
    ...matches.map((match) => `${match.line.lineId} is ${nameOf(match)} by ${match.matchedBy}`),
    ...unmatched.map(({ line, fits }) => `${line.lineId} could be ${fits.map(nameOf).sort().join(', ') || 'nothing'}`),
  ].sort();
}

test('a line with the reference of one payment is that payment, whatever its amount and time', () => {
  const payments = [
    payment('a', { bankReference: '111111111111' }),
    payment('b', { bankReference: '222222222222' }),
  ];
  const lines = [
    debit('1', { bankReference: '222222222222', amountPaise: 1, postedAt: at(-100 * HOUR) }),
    debit('2', { bankReference: '111111111111' }),
    // The bank took the money for "a" twice.
    debit('3', { bankReference: '111111111111' }),
  ];
  assert.deepEqual(decisions({ payments, lines }), [
    'line_1 is pay_b by reference',
    'line_2 is pay_a by reference',
    'line_3 is pay_a by reference',
  ]);
});

test('a reference that two payments have decides nothing, even when the amount fits only one', () => {
  const payments = [
    payment('a', { bankReference: '111111111111' }),
    payment('b', { bankReference: '111111111111', amountPaise: 100 }),
  ];
  const lines = [debit('1', { bankReference: '111111111111' })];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 could be pay_a, pay_b']);
});

test('a debit is compared with payments and a credit with refunds', () => {
  const bankReference = '111111111111';
  const records = { payments: [payment('a', { bankReference })], refunds: [refund('r', 'a', { bankReference })] };
  const lines = [debit('1', { bankReference }), credit('2', { bankReference })];
  assert.deepEqual(decisions({ ...records, lines }), [
    'line_1 is pay_a by reference',
    'line_2 is rfd_r of pay_a by reference',
  ]);
});

test('without a reference, the amount and the time decide when only one payment and one line fit', () => {
  const payments = [payment('a'), payment('b', { amountPaise: 100 })];
  assert.deepEqual(decisions({ payments, lines: [debit('1')] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments, lines: [debit('1', { amountPaise: 49901 })] }), ['line_1 could be nothing']);
});

test('one reference is enough to compare by amount, but two different ones are two payments', () => {
  const known = payment('a', { bankReference: '111111111111' });
  const lineWithOther = debit('1', { bankReference: '999999999999' });
  assert.deepEqual(decisions({ payments: [known], lines: [debit('1')] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments: [payment('a')], lines: [lineWithOther] }), ['line_1 is pay_a by amount_and_time']);
  assert.deepEqual(decisions({ payments: [known], lines: [lineWithOther] }), ['line_1 could be nothing']);
});

test('a debit fits from 5 minutes before the payment started until 24 hours after', () => {
  const decide = (ms) => decisions({ payments: [payment('a')], lines: [debit('1', { postedAt: at(ms) })] });
  const itFits = ['line_1 is pay_a by amount_and_time'];
  const itDoesNot = ['line_1 could be nothing'];
  assert.deepEqual(decide(-5 * MINUTE - 1), itDoesNot);
  assert.deepEqual(decide(-5 * MINUTE), itFits);
  assert.deepEqual(decide(24 * HOUR), itFits);
  assert.deepEqual(decide(24 * HOUR + 1), itDoesNot);
});

test('a credit fits any time after its refund was asked for, not at that moment or before', () => {
  const decide = (ms) =>
    decisions({
      payments: [payment('a')],
      refunds: [refund('r', 'a', { createdAt: at(0) })],
      lines: [credit('1', { postedAt: at(ms) })],
    });
  assert.deepEqual(decide(0), ['line_1 could be nothing']);
  assert.deepEqual(decide(1), ['line_1 is rfd_r of pay_a by amount_and_time']);
  assert.deepEqual(decide(1000 * HOUR), ['line_1 is rfd_r of pay_a by amount_and_time']);
});

test('a line that fits two payments stays unmatched and names both', () => {
  const payments = [payment('a'), payment('b', { startedAt: at(30 * SECOND) })];
  assert.deepEqual(decisions({ payments, lines: [debit('1')] }), ['line_1 could be pay_a, pay_b']);
});

test('two lines that fit one payment both stay unmatched', () => {
  const lines = [debit('1'), debit('2')];
  assert.deepEqual(decisions({ payments: [payment('a')], lines }), ['line_1 could be pay_a', 'line_2 could be pay_a']);
});

test('a line with one choice is not matched when that payment also fits another line', () => {
  // Line 1 fits only a. Line 2 fits a and b. Giving line 1 to a would be sensible, and still a guess.
  const payments = [payment('a'), payment('b', { startedAt: at(20 * HOUR) })];
  const lines = [debit('1'), debit('2', { postedAt: at(21 * HOUR) })];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 could be pay_a', 'line_2 could be pay_a, pay_b']);
});

test('a payment that has its line by reference is no longer a choice for the others', () => {
  const payments = [payment('a', { bankReference: '111111111111' }), payment('b')];
  const lines = [debit('1', { bankReference: '111111111111' }), debit('2')];
  assert.deepEqual(decisions({ payments, lines }), ['line_1 is pay_a by reference', 'line_2 is pay_b by amount_and_time']);
});

test('two payments that name the same refund id are kept apart', () => {
  const payments = [payment('a'), payment('b')];
  const refunds = [refund('r', 'a'), refund('r', 'b', { bankReference: '111111111111', amountPaise: 100 })];
  const lines = [credit('1'), credit('2', { bankReference: '111111111111', amountPaise: 100 })];
  assert.deepEqual(decisions({ payments, refunds, lines }), [
    'line_1 is rfd_r of pay_a by amount_and_time',
    'line_2 is rfd_r of pay_b by reference',
  ]);
});

const DAY = 24 * HOUR;
const order = (name, changes = {}) => ({ orderId: `ord_${name}`, amountPaise: 49900, status: 'paid', ...changes });

const compare = (records) =>
  compareRecords({ asOf: at(2 * DAY), refundDueDays: 5, orders: [], payments: [], refunds: [], lines: [], ...records });

// Every problem as [code, amount in paise].
const found = (records) => compare(records).problems.map((problem) => [problem.code, problem.amountPaise]);

function onlyProblem(records) {
  const { problems } = compare(records);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  return problems[0];
}

// A payment whose three records agree: the examples below break one thing at a time. Different amounts keep the
// payments of one example apart.
const agreeing = { orders: [order('a')], payments: [payment('a')], lines: [debit('1')] };

test('records that agree have every line matched and no problem', () => {
  const payments = Array.from({ length: 200 }, (_, i) =>
    payment(`${1000 + i}`, { bankReference: i % 2 ? `${636312345000 + i}` : null, amountPaise: 10_000 + i }),
  );
  const orders = payments.map((p) => ({ orderId: p.orderId, amountPaise: p.amountPaise, status: 'paid' }));
  const lines = payments.map((p, i) => debit(`${1000 + i}`, { bankReference: p.bankReference, amountPaise: p.amountPaise }));

  const result = compare({ orders, payments, lines });

  assert.equal(result.matches.length, 200);
  assert.ok(result.matches.every((match) => match.lineId.slice(5) === match.paymentId.slice(4)));
  assert.deepEqual(result.problems, []);
  assert.equal(result.moneyAtRiskPaise, 0);
});

test('DEBITED_NOT_CONFIRMED: the bank took the money and the order is failed, pending or missing', () => {
  const failed = { ...agreeing, orders: [order('a', { status: 'failed' })], payments: [payment('a', { status: 'failed' })] };
  assert.deepEqual(onlyProblem(failed), {
    code: 'DEBITED_NOT_CONFIRMED',
    amountPaise: 49900,
    reason: "The bank took ₹499.00, but the shop's order says the payment failed and nobody has asked for a refund.",
    orderIds: ['ord_a'],
    paymentIds: ['pay_a'],
    refundIds: [],
    lineIds: ['line_1'],
  });
  const pending = onlyProblem({ ...failed, orders: [order('a', { status: 'pending' })] });
  assert.match(pending.reason, /but the shop's order is still waiting for the payment and/);
  const missing = onlyProblem({ ...failed, orders: [] });
  assert.match(missing.reason, /but the shop has no such order and/);
  assert.deepEqual(missing.orderIds, ['ord_a']);
});

test('DEBITED_NOT_CONFIRMED near misses: the order is paid, nothing was taken, or it all came back', () => {
  const orders = [order('a', { status: 'failed' })];
  const payments = [payment('a', { status: 'failed' })];
  const refunds = [refund('r', 'a')];
  assert.deepEqual(found(agreeing), []);
  assert.deepEqual(found({ orders, payments }), []);
  assert.deepEqual(found({ orders, payments, refunds, lines: [debit('1'), credit('2')] }), []);
});

test('a refund that is only asked for or sent has not come back, and part of the money leaves the rest', () => {
  const failed = { orders: [order('a', { status: 'failed' })], payments: [payment('a', { status: 'failed' })] };
  const lines = [debit('1')];
  for (const status of ['created', 'processed']) {
    const problem = onlyProblem({ ...failed, lines, refunds: [refund('r', 'a', { status })] });
    assert.equal(problem.amountPaise, 49900);
    assert.match(problem.reason, /the refund has not reached the bank yet\.$/);
    assert.deepEqual(problem.refundIds, ['rfd_r']);
  }
  const refused = onlyProblem({ ...failed, lines, refunds: [refund('r', 'a', { status: 'failed' })] });
  assert.match(refused.reason, /the refund did not go through\.$/);

  const refunds = [refund('r', 'a', { amountPaise: 10000 })];
  const part = onlyProblem({ ...failed, refunds, lines: [debit('1'), credit('2', { amountPaise: 10000 })] });
  assert.equal(part.amountPaise, 39900);
  assert.match(part.reason, /only ₹100\.00 has come back\.$/);
  assert.deepEqual(part.lineIds, ['line_1', 'line_2']);
});

test('CONFIRMED_NOT_SETTLED: the payment is paid and no bank line shows it', () => {
  assert.deepEqual(onlyProblem({ orders: [order('a')], payments: [payment('a')] }), {
    code: 'CONFIRMED_NOT_SETTLED',
    amountPaise: 49900,
    reason: 'The payment company says ₹499.00 was paid, but the bank never shows that money being taken.',
    orderIds: ['ord_a'],
    paymentIds: ['pay_a'],
    refundIds: [],
    lineIds: [],
  });
});

test('CONFIRMED_NOT_SETTLED near misses: the payment is not paid, or an unmatched line may be its debit', () => {
  const orders = [order('a', { status: 'failed' })];
  for (const status of ['created', 'failed']) {
    assert.deepEqual(found({ orders, payments: [payment('a', { status })] }), []);
  }
  const twins = { orders: [order('a'), order('b')], payments: [payment('a'), payment('b')], lines: [debit('1')] };
  assert.deepEqual(found(twins), [['UNMATCHED', 49900]]);
});

test('DOUBLE_DEBIT: two tries for one order were both taken', () => {
  const second = payment('b', { orderId: 'ord_a', startedAt: at(2 * DAY) });
  const twoDebits = { ...agreeing, payments: [payment('a'), second], lines: [debit('1'), debit('2', { postedAt: at(2 * DAY) })] };
  assert.deepEqual(onlyProblem(twoDebits), {
    code: 'DOUBLE_DEBIT',
    amountPaise: 49900,
    reason: 'The bank took money twice for one order, and the extra ₹499.00 has not come back.',
    orderIds: ['ord_a'],
    paymentIds: ['pay_a', 'pay_b'],
    refundIds: [],
    lineIds: ['line_1', 'line_2'],
  });
});

test('DOUBLE_DEBIT also when the bank took one payment twice, and it replaces DEBITED_NOT_CONFIRMED', () => {
  const bankReference = '111111111111';
  const records = {
    orders: [order('a', { status: 'failed' })],
    payments: [payment('a', { status: 'failed', bankReference })],
    lines: ['1', '2', '3'].map((name) => debit(name, { bankReference })),
  };
  const problem = onlyProblem(records);
  assert.equal(problem.code, 'DOUBLE_DEBIT');
  // The order isn't paid, so none of the three should have been taken.
  assert.equal(problem.amountPaise, 149700);
  assert.match(problem.reason, /took money three times for one order that is not paid, and ₹1,497\.00 has/);
  const paid = onlyProblem({ ...records, orders: [order('a')], payments: [payment('a', { bankReference })] });
  assert.equal(paid.amountPaise, 99800);
  assert.match(paid.reason, /took money three times for one order, and the extra ₹998\.00 has/);
});

test('DOUBLE_DEBIT near misses: one try was not taken, the tries are for two orders, or the extra came back', () => {
  const second = payment('b', { orderId: 'ord_a', startedAt: at(2 * DAY) });
  const lines = [debit('1'), debit('2', { postedAt: at(2 * DAY) })];
  const notTaken = { ...agreeing, payments: [payment('a'), { ...second, status: 'failed' }] };
  const twoOrders = { orders: [order('a'), order('b')], payments: [payment('a'), { ...second, orderId: 'ord_b' }], lines };
  const cameBack = {
    ...agreeing,
    payments: [payment('a'), second],
    refunds: [refund('r', 'b', { createdAt: at(2 * DAY + HOUR) })],
    lines: [...lines, credit('3', { postedAt: at(2 * DAY + 2 * HOUR) })],
  };
  for (const records of [notTaken, twoOrders, cameBack]) assert.deepEqual(found(records), []);
});

test('the extra debit is the one that is not the earliest on a paid payment', () => {
  // The first try failed but was taken, the second is paid. So the first ₹500 is the extra, not the later ₹499.
  const records = {
    ...agreeing,
    payments: [
      payment('a', { status: 'failed', amountPaise: 50000 }),
      payment('b', { orderId: 'ord_a', startedAt: at(HOUR) }),
    ],
    lines: [debit('1', { amountPaise: 50000 }), debit('2', { postedAt: at(HOUR) })],
  };
  const amountOf = (payments) => found({ ...records, payments }).find(([code]) => code === 'DOUBLE_DEBIT')[1];
  assert.equal(amountOf(records.payments), 50000);
  // When neither is paid, the earliest is the right one.
  assert.equal(amountOf(records.payments.map((p) => ({ ...p, status: 'failed' }))), 49900);
});

test('a double debit is less by what came back, whichever of the two payments was refunded', () => {
  const records = {
    ...agreeing,
    payments: [payment('a'), payment('b', { orderId: 'ord_a', startedAt: at(2 * DAY) })],
    lines: [debit('1'), debit('2', { postedAt: at(2 * DAY) }), credit('3', { amountPaise: 10000, postedAt: at(2 * DAY + 2 * HOUR) })],
  };
  const refundOf = (name) => [refund('r', name, { amountPaise: 10000 })];
  for (const name of ['a', 'b']) {
    const partlyBack = onlyProblem({ ...records, refunds: refundOf(name) });
    assert.equal(partlyBack.amountPaise, 39900);
    assert.match(partlyBack.reason, /and ₹399\.00 of the extra ₹499\.00 has not come back\.$/);
  }
});

test('when one of two debits came back but the order failed, the other one is still missing', () => {
  const records = {
    orders: [order('a', { status: 'failed' })],
    payments: [payment('a', { status: 'failed' }), payment('b', { orderId: 'ord_a', status: 'failed', startedAt: at(2 * DAY) })],
    refunds: [refund('r', 'b', { createdAt: at(2 * DAY + HOUR) })],
    lines: [debit('1'), debit('2', { postedAt: at(2 * DAY) }), credit('3', { postedAt: at(2 * DAY + 2 * HOUR) })],
  };
  const problem = onlyProblem(records);
  assert.deepEqual([problem.code, problem.amountPaise], ['DOUBLE_DEBIT', 49900]);
  assert.match(problem.reason, /one order that is not paid, and ₹499\.00 of ₹998\.00 has not come back\.$/);
});

test('AMOUNT_MISMATCH: the shop, the payment company and the bank show different amounts', () => {
  const bankReference = '111111111111';
  const problem = onlyProblem({
    orders: [order('a', { amountPaise: 50000 })],
    payments: [payment('a', { bankReference })],
    lines: [debit('1', { bankReference, amountPaise: 49800 })],
  });
  assert.deepEqual(problem, {
    code: 'AMOUNT_MISMATCH',
    amountPaise: 200,
    reason: "The amounts do not agree: the shop's order says ₹500.00, the payment company says ₹499.00 and the bank took ₹498.00.",
    orderIds: ['ord_a'],
    paymentIds: ['pay_a'],
    refundIds: [],
    lineIds: ['line_1'],
  });
});

test('AMOUNT_MISMATCH: a refund and the money that came back differ', () => {
  const bankReference = '111111111111';
  const problem = onlyProblem({
    ...agreeing,
    refunds: [refund('r', 'a', { bankReference })],
    lines: [debit('1'), credit('2', { bankReference, amountPaise: 49899 })],
  });
  assert.equal(problem.code, 'AMOUNT_MISMATCH');
  assert.equal(problem.amountPaise, 1);
  assert.equal(problem.reason, 'The payment company says the refund is ₹499.00, but ₹498.99 came back in the bank.');
  assert.deepEqual([problem.refundIds, problem.lineIds], [['rfd_r'], ['line_2']]);
});

test('AMOUNT_MISMATCH near misses: a failed try nobody was charged for, and a refund of part of the payment', () => {
  const orders = [order('a', { amountPaise: 50000, status: 'failed' })];
  assert.deepEqual(found({ orders, payments: [payment('a', { status: 'failed' })] }), []);
  const refunds = [refund('r', 'a', { amountPaise: 100 })];
  assert.deepEqual(found({ ...agreeing, refunds, lines: [debit('1'), credit('2', { amountPaise: 100 })] }), []);
});

test('REFUND_LATE: just before, exactly at and just after the due moment, and the day before and after', () => {
  const createdAt = at(HOUR);
  const refunds = [refund('r', 'a', { createdAt })];
  const lateAt = (ms, refundDueDays = 5) =>
    found({ ...agreeing, refunds, refundDueDays, asOf: new Date(createdAt.getTime() + ms) });
  const late = [['REFUND_LATE', 49900]];

  assert.deepEqual(lateAt(4 * DAY), []);
  assert.deepEqual(lateAt(5 * DAY - 1), []);
  assert.deepEqual(lateAt(5 * DAY), []);
  assert.deepEqual(lateAt(5 * DAY + 1), late);
  assert.deepEqual(lateAt(6 * DAY), late);
  // The number of days is the run's own.
  assert.deepEqual(lateAt(5 * DAY + 1, 6), []);
  assert.deepEqual(lateAt(DAY + 1, 1), late);
});

test('a late refund says when it was due, as a date in India', () => {
  // Due on 2 January at 20:00 UTC, which is already 3 January in India.
  const refunds = [refund('r', 'a', { createdAt: new Date('2026-12-28T20:00:00Z') })];
  const asOf = new Date('2027-01-10T00:00:00Z');
  assert.deepEqual(onlyProblem({ ...agreeing, refunds, asOf }), {
    code: 'REFUND_LATE',
    amountPaise: 49900,
    reason: 'The refund of ₹499.00 has not reached the bank, and the money was due by 3 January 2027.',
    orderIds: ['ord_a'],
    paymentIds: ['pay_a'],
    refundIds: ['rfd_r'],
    lineIds: [],
  });
});

test('an unmatched credit excuses the refund it may be, but not a missing debit', () => {
  // Two refunds of one amount and one credit: it's one of them, and nobody can say which.
  const records = {
    asOf: at(30 * DAY),
    orders: [order('a'), order('b')],
    payments: [payment('a', { bankReference: '111111111111' }), payment('b', { bankReference: '222222222222' })],
    refunds: [refund('r1', 'a'), refund('r2', 'b')],
    lines: [debit('1', { bankReference: '111111111111' }), credit('3', { postedAt: at(20 * DAY) })],
  };
  assert.deepEqual(found(records).map(([code]) => code), ['CONFIRMED_NOT_SETTLED', 'UNMATCHED']);
});

test('REFUND_LATE near misses: it arrived late, or a failed one was tried again', () => {
  const asOf = at(30 * DAY);
  const arrived = { ...agreeing, asOf, refunds: [refund('r', 'a')], lines: [debit('1'), credit('2', { postedAt: at(20 * DAY) })] };
  assert.deepEqual(found(arrived), []);

  const failed = refund('r1', 'a', { status: 'failed' });
  const newer = refund('r2', 'a', { createdAt: at(28 * DAY) });
  assert.deepEqual(found({ ...agreeing, asOf, refunds: [failed, newer] }), []);
  const alone = onlyProblem({ ...agreeing, asOf, refunds: [failed] });
  assert.match(alone.reason, /^The refund of ₹499\.00 did not go through, and the money was due by /);
  // One that didn't fail is still expected, whatever came after it.
  assert.deepEqual(found({ ...agreeing, asOf, refunds: [{ ...failed, status: 'created' }, newer] }), [['REFUND_LATE', 49900]]);
});

test('UNMATCHED: every kind of unclear line has its reason and names what fits', () => {
  const reasonFor = (records) => onlyProblem(records).reason;
  const failed = { status: 'failed' };
  const twins = [payment('a', failed), payment('b', failed)];

  assert.equal(reasonFor({ lines: [debit('1')] }), 'The bank took ₹499.00, but no payment fits it, so a person has to look.');
  assert.equal(
    reasonFor({ lines: [credit('1', { amountPaise: 12_345_678 })] }),
    '₹1,23,456.78 came back in the bank, but no refund fits it, so a person has to look.',
  );
  const problem = onlyProblem({ payments: twins, lines: [debit('1')] });
  assert.equal(problem.reason, 'The bank took ₹499.00, and two payments fit it equally well, so a person has to decide.');
  assert.deepEqual([problem.orderIds, problem.paymentIds, problem.lineIds], [['ord_a', 'ord_b'], ['pay_a', 'pay_b'], ['line_1']]);

  const bankReference = '111111111111';
  assert.equal(
    reasonFor({ payments: twins.map((p) => ({ ...p, bankReference })), lines: [debit('1', { bankReference })] }),
    'The bank took ₹499.00, but two payments have its bank reference number, so a person has to decide.',
  );
  const twoLines = compare({ payments: [payment('a', failed)], lines: [debit('1'), debit('2')] }).problems;
  assert.equal(twoLines.length, 2);
  assert.match(twoLines[0].reason, /but the only payment that fits it could also belong to another bank line/);
});

test('an unmatched credit names the payments of its refunds, each id once', () => {
  const problem = onlyProblem({
    payments: ['a', 'b'].map((name) => payment(name, { orderId: 'ord_a', status: 'failed' })),
    refunds: [refund('same', 'a'), refund('same', 'b')],
    lines: [credit('1')],
  });
  assert.deepEqual(
    [problem.orderIds, problem.paymentIds, problem.refundIds],
    [['ord_a'], ['pay_a', 'pay_b'], ['rfd_same']],
  );
});

test('money at risk counts an order once, at its largest problem, and every unmatched line', () => {
  const bankReference = '111111111111';
  const { problems, moneyAtRiskPaise } = compare({
    asOf: at(30 * DAY),
    // One order with three problems: taken but failed, a different amount, and a refund that never came.
    orders: [order('a', { status: 'failed', amountPaise: 50000 }), order('b')],
    payments: [payment('a', { status: 'failed', bankReference }), payment('b')],
    refunds: [refund('r', 'a')],
    lines: [debit('1', { bankReference }), debit('2', { amountPaise: 700 }), debit('3', { amountPaise: 800 })],
  });
  assert.deepEqual(problems.map((problem) => [problem.code, problem.amountPaise]), [
    ['DEBITED_NOT_CONFIRMED', 49900],
    ['CONFIRMED_NOT_SETTLED', 49900],
    ['AMOUNT_MISMATCH', 100],
    ['REFUND_LATE', 49900],
    ['UNMATCHED', 800],
    ['UNMATCHED', 700],
  ]);
  assert.equal(moneyAtRiskPaise, 49900 + 49900 + 700 + 800);
});

test('no reason has a code, an id or a long dash in it', () => {
  const { problems } = compare(messyRecords(600));
  assert.equal(new Set(problems.map((problem) => problem.code)).size, 6);
  for (const { reason } of problems) {
    assert.match(reason, /^[A-Z₹][^–—_]*\.$/);
    assert.ok(reason.length <= 200, reason);
  }
});

test('the records give the same result in any order', () => {
  const records = messyRecords(600);
  const expected = compare(records);
  assert.ok(expected.matches.length > 100 && expected.problems.length > 100);
  const random = numbersFrom(7);
  for (let i = 0; i < 20; i += 1) {
    const shuffled = Object.fromEntries(
      Object.entries(records).map(([name, value]) => [name, Array.isArray(value) ? shuffle(value, random) : value]),
    );
    assert.deepEqual(compare(shuffled), expected);
  }
});

// Repeatable "random" numbers from 0 to 1, so a failure can be seen again.
function numbersFrom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) / 2 ** 24;
  };
}

function shuffle(items, random) {
  return items.map((item) => ({ item, key: random() })).sort((a, b) => a.key - b.key).map(({ item }) => item);
}

// Many payments with few amounts and close times, where anything can be wrong. Not the simulator's data: this only
// has to be full of ties and unclear cases.
function messyRecords(count) {
  const random = numbersFrom(1);
  const pick = (...choices) => choices[Math.floor(random() * choices.length)];
  const records = { asOf: at(30 * DAY), refundDueDays: 5, orders: [], payments: [], refunds: [], lines: [] };
  for (let i = 0; i < count; i += 1) {
    const name = String(100000 + i);
    const amountPaise = pick(100, 49900, 1000 + i, 5000 + i);
    const bankReference = pick(null, String(636312345000 + i), String(636312345000 + (i % 50)));
    const startedAt = at(pick(0, 1, 2) * 5 * DAY + i * SECOND);
    const later = (ms) => new Date(startedAt.getTime() + ms);
    const orderId = `ord_${pick(name, name, name, String(100000 + (i % 40)))}`;
    const line = { amountPaise: pick(amountPaise, amountPaise, amountPaise + 100), bankReference: pick(null, bankReference) };
    if (random() < 0.9) records.orders.push(order(name, { amountPaise, status: pick('paid', 'paid', 'failed', 'pending') }));
    records.payments.push(payment(name, { orderId, amountPaise, bankReference, startedAt, status: pick('paid', 'failed', 'created') }));
    if (random() < 0.8) records.lines.push(debit(name, { ...line, postedAt: later(MINUTE) }));
    if (random() < 0.1) records.lines.push(debit(`${name}x`, { ...line, postedAt: later(MINUTE) }));
    if (random() < 0.3) {
      const status = pick('created', 'processed', 'failed');
      records.refunds.push(refund(name, name, { amountPaise, bankReference, status, createdAt: later(HOUR) }));
      if (random() < 0.5) records.lines.push(credit(name, { ...line, postedAt: later(DAY) }));
    }
  }
  return records;
}
