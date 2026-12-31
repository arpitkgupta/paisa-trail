import assert from 'node:assert/strict';
import test from 'node:test';
import { readEntryPicture, readPicture } from '../src/payment/picture.js';
import { readEntry, readHeadline, readWhereNow } from '../src/payment/words-for-story.js';

const AMOUNT = 49900;
const event = (source, type, more) => ({ source, type, at: '2026-12-28T09:14:00.000Z', amountPaise: AMOUNT, refundId: null, missing: false, ...more });
const debit = event('bank', 'bank.debit');
const refund = {
  refundId: 'rfd_Ha20cVn7',
  amountPaise: AMOUNT,
  status: 'created',
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
  dueAt: '2027-01-02T10:00:00.000Z',
  arrivedAt: null,
};
const problem = (code, more) => ({ code, amountPaise: AMOUNT, reason: 'Why.', paymentIds: ['pay_1'], refundIds: [], lines: [], ...more });
const story = ({ status = 'paid', orderStatus = 'paid', events = [debit], ...more } = {}) => ({
  asOf: '2026-12-30T00:00:00.000Z',
  matchingState: 'done',
  problems: [],
  refunds: [],
  otherPaymentIds: [],
  events: [event('shop', 'order.created'), ...events],
  ...more,
  payment: { amountPaise: AMOUNT, status, orderStatus },
});
const marks = ({ records }) => records.map(({ mark }) => mark).join(' ');

test('money taken for an order that failed stops where the records stop', () => {
  const problems = [problem('DEBITED_NOT_CONFIRMED')];
  const failed = readPicture(story({ status: 'failed', orderStatus: 'failed', problems }));
  assert.deepEqual(failed.line, { from: 0, to: 1.5 });
  assert.equal(marks(failed), 'ok bad bad');
  // The payment company has it, and only the shop doesn't know.
  const onlyShop = readPicture(story({ orderStatus: null, problems }));
  assert.deepEqual(onlyShop.line, { from: 0, to: 2.5 });
  assert.equal(onlyShop.records[2].says, 'No such order');
});

test('money the bank never saw is drawn as a claim, not as money', () => {
  const { line, records } = readPicture(story({ events: [], problems: [problem('CONFIRMED_NOT_SETTLED')] }));
  assert.deepEqual(line, { from: 1.5, to: 3, isClaim: true });
  assert.equal(records[0].mark, 'missing');
});

test('the second debit of an order goes as far as its own payment did', () => {
  const lines = [1, 2].map((id) => ({ lineId: `line_${id}`, direction: 'debit', postedAt: debit.at }));
  const paid = story({ problems: [problem('DOUBLE_DEBIT', { lines })] });
  const failed = story({ status: 'failed' });
  assert.deepEqual(readPicture(paid, [failed]).second.path, [1, 1.5, 2]);
  assert.equal(readPicture(paid, [failed]).records[1].says, "One worked, one didn't");
  assert.deepEqual(readPicture(paid, [paid]).second.path, [1, 2.5, 3]);
  // Seen from the payment that failed, the order was still paid once.
  assert.equal(readPicture({ ...failed, problems: paid.problems }, [paid]).line.to, 3);
});

test('only the record with a different amount is marked', () => {
  const taken = event('bank', 'bank.debit', { amountPaise: 40000 });
  const mismatch = readPicture(story({ events: [taken], problems: [problem('AMOUNT_MISMATCH', { amountPaise: 9900 })] }));
  assert.equal(marks(mismatch), 'bad ok ok');
  assert.deepEqual(mismatch.records.map(({ says }) => says), ['₹400.00', '₹499.00', '₹499.00']);
});

test('a refund that came back with another amount shows the refund, not the payment', () => {
  const credit = event('bank', 'bank.credit', { amountPaise: 40000, refundId: refund.refundId });
  const problems = [problem('AMOUNT_MISMATCH', { amountPaise: 9900, refundIds: [refund.refundId] })];
  const { records } = readPicture(story({ events: [debit, credit], refunds: [{ ...refund, arrivedAt: credit.at }], problems }));
  assert.deepEqual(records.slice(0, 2).map(({ says }) => says), ['₹400.00 came back', '₹499.00 refunded']);
});

test('a late refund breaks on its way back, one that is still on time does not count as wrong', () => {
  const late = { ...refund, dueAt: '2026-12-29T10:00:00.000Z' };
  const problems = [problem('REFUND_LATE', { refundIds: [refund.refundId] })];
  const broken = readPicture(story({ refunds: [late], problems }));
  assert.deepEqual(broken.second, { path: [2, 1.5, 1], isRefund: true });
  assert.equal(readHeadline(story({ refunds: [late], problems })).first, 'was due back by 29 Dec.');
  const waiting = readPicture(story({ refunds: [refund] }));
  assert.equal(waiting.second.isOnTime, true);
  assert.equal(marks(waiting), 'ok ok ok');
});

test('without a problem nothing is marked as wrong, and an unchecked bank says nothing', () => {
  assert.equal(marks(readPicture(story({ status: 'failed', orderStatus: 'failed', events: [] }))), 'silent stopped stopped');
  const unpaidOrder = readPicture(story({ orderStatus: 'pending' }));
  assert.deepEqual(unpaidOrder.line, { from: 0, to: 2.5, isCalm: true });
  const unchecked = story({ matchingState: 'not_run', events: [] });
  assert.equal(readPicture(unchecked).records[0].says, 'Not compared yet');
  assert.equal(readHeadline(unchecked).first, "hasn't been checked yet.");
  assert.match(readWhereNow(unchecked).text, /can't say where the money is/);
});

test('where the money is follows the refund', () => {
  const where = (refunds) => readWhereNow(story({ status: 'failed', orderStatus: 'failed', refunds, problems: [problem('DEBITED_NOT_CONFIRMED')] }));
  assert.match(where([]).text, /Nobody has asked for a refund/);
  assert.match(where([refund]).text, /asked for on 28 Dec and is due by 2 Jan/);
  assert.match(where([{ ...refund, status: 'failed' }]).text, /it failed/);
  assert.match(where([{ ...refund, dueAt: '2026-12-29T10:00:00.000Z' }]).text, /was due by 29 Dec/);
});

test('a bank entry with no payment says which way the money went', () => {
  const entry = (direction, paymentIds) => ({ amountPaise: AMOUNT, paymentIds, lines: [{ direction, amountPaise: AMOUNT, postedAt: debit.at }] });
  assert.equal(readEntry(entry('credit', [])).second, 'No refund explains it.');
  assert.equal(readEntryPicture(entry('credit', [])).line.isBack, true);
  assert.equal(readEntry(entry('debit', ['pay_1', 'pay_2'])).second, '2 payments could explain it.');
  assert.equal(readEntryPicture(entry('debit', ['pay_1', 'pay_2'])).records[1].says, '2 payments might fit');
});
