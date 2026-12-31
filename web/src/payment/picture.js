import { formatRupees } from '../lib/money.js';
import { REFUND_STATUSES } from '../lib/words.js';
import { refundTiming } from './refund-timing.js';

// The money's way: 0 is the customer, 1 the bank, 2 the payment company, 3 the shop. A half is a break between two.
//
// Turns a payment's story into what the picture draws:
// - line: how far the money got. isClaim is when somebody says it moved and the bank doesn't. isCalm is
//   when stopping there is not a problem.
// - second: the extra debit, or the refund on its way back. It goes from path[0] and stops at path[1]; path[2] is where
//   it should have ended.
// - records: what the bank, the payment company and the shop say, in that order. Each has a mark: ok, bad, missing
//   (it should be there), stopped (it ended, and that's fine) or silent (it has nothing to say).
// `others` are the stories of the other payments in the same problem.
export function readPicture(story, others = []) {
  const problem = mainProblem(story);
  const records = [bankSays(story), companySays(story), shopSays(story)];
  const plain = { line: readLine(story), second: readRefund(story), records };
  if (!problem) return { ...plain, line: plain.line && { ...plain.line, isCalm: true }, records: records.map(calm) };
  return DRAWN[problem.code]?.({ story, problem, others, plain }) ?? plain;
}

// The problem the page is about. A bank entry that only might belong here comes after everything that's certain.
export function mainProblem({ problems }) {
  return problems.find(({ code }) => code !== 'UNMATCHED') ?? problems[0] ?? null;
}

const DRAWN = {
  DEBITED_NOT_CONFIRMED: ({ plain }) => ({ ...plain, second: null }),

  CONFIRMED_NOT_SETTLED: ({ plain }) => ({
    ...plain,
    records: withBank(plain, { says: 'Nothing', notes: ['No entry for this payment'], mark: 'missing' }),
  }),

  DOUBLE_DEBIT({ story, problem, others, plain }) {
    const tries = [story, ...others].map(({ payment }) => payment.status);
    const worked = tries.filter((status) => status === 'paid').length;
    const isShopPaid = story.payment.orderStatus === 'paid';
    const debits = problem.lines.filter(({ direction }) => direction === 'debit');
    const bank = { says: debits.length === 2 ? 'Taken twice' : `Taken ${debits.length} times`, notes: debits.map(({ postedAt }) => ({ at: postedAt })), mark: 'ok' };
    const company = tries.length < 2 ? plain.records[1] : { says: triesInWords(worked, tries.length), notes: [], mark: 'ok' };
    return {
      line: { from: 0, to: worked === 0 ? 1.5 : isShopPaid ? 3 : 2.5 },
      second: { path: worked > 1 ? [1, 2.5, 3] : [1, 1.5, 2] },
      records: [bank, company, plain.records[2]],
    };
  },

  AMOUNT_MISMATCH({ story, problem, plain }) {
    if (problem.refundIds.length > 0) return drawRefundMismatch(story, problem, plain);
    const order = story.events.find(({ type }) => type === 'order.created');
    const debits = bankLines(story, 'bank.debit');
    const amounts = [debits.length > 0 ? total(debits) : null, story.payment.amountPaise, order?.amountPaise ?? null];
    const known = amounts.filter((amount) => amount !== null);
    const records = plain.records.map((record, index) => {
      if (amounts[index] === null) return record;
      const isAlone = known.filter((amount) => amount === amounts[index]).length === 1;
      return { ...record, says: formatRupees(amounts[index]), mark: isAlone ? 'bad' : 'ok' };
    });
    return { ...plain, second: null, records };
  },

  REFUND_LATE({ story, problem, plain }) {
    const refund = story.refunds.find(({ refundId }) => problem.refundIds.includes(refundId));
    const debits = bankLines(story, 'bank.debit');
    const notes = debits.length > 0 ? [`Took ${formatRupees(total(debits))}`, { at: debits[0].at }] : [];
    return {
      ...plain,
      second: { path: [2, 1.5, 1], isRefund: true },
      records: [{ says: 'No refund yet', notes, mark: 'bad' }, refundSays(refund), plain.records[2]],
    };
  },

  UNMATCHED: ({ plain }) => ({
    ...plain,
    records: withBank(plain, { says: 'One entry may fit', notes: [], mark: 'silent' }),
  }),
};

// The picture for a bank entry that belongs to no payment we can name.
export function readEntryPicture({ paymentIds, lines: [entry] }) {
  const isBack = entry.direction === 'credit';
  const fits = paymentIds.length;
  const nothing = isBack ? 'No refund fits' : 'No payment fits';
  return {
    line: { from: 0, to: 1.5, isBack },
    second: null,
    records: [
      { says: `${formatRupees(entry.amountPaise)} ${isBack ? 'returned' : 'taken'}`, notes: [{ at: entry.postedAt }], mark: 'ok' },
      { says: fits === 0 ? nothing : `${fits} ${fits === 1 ? 'payment' : 'payments'} might fit`, notes: [], mark: 'silent' },
      { says: fits === 0 ? 'No order fits' : "Can't tell which order", notes: [], mark: 'silent' },
    ],
  };
}

function readLine(story) {
  const { payment, matchingState } = story;
  const isPaid = payment.status === 'paid';
  const end = payment.orderStatus === 'paid' ? 3 : 2.5;
  const debits = bankLines(story, 'bank.debit');
  if (matchingState !== 'done' || debits.length === 0) return isPaid ? { from: 1.5, to: end, isClaim: true } : null;
  if (isPaid) return { from: 0, to: end };
  // The payment company sent it all back, so it did reach them.
  return { from: 0, to: total(bankLines(story, 'bank.credit')) >= total(debits) ? 2 : 1.5 };
}

function readRefund(story) {
  const refund = story.refunds.at(-1);
  const timing = refund && refundTiming(refund, story);
  if (timing === 'arrived' || timing === 'arrived_late') return { path: [2, 1, 1], isRefund: true };
  if (timing === 'on_time') return { path: [2, 1.5, 1], isRefund: true, isOnTime: true };
  return null;
}

function drawRefundMismatch(story, problem, plain) {
  const refund = story.refunds.find(({ refundId }) => problem.refundIds.includes(refundId));
  const credits = bankLines(story, 'bank.credit').filter(({ refundId }) => refundId === refund.refundId);
  const bank = { says: `${formatRupees(total(credits))} came back`, notes: credits.map(({ at }) => ({ at })), mark: 'bad' };
  const company = { ...refundSays(refund), says: `${formatRupees(refund.amountPaise)} refunded` };
  return { ...plain, second: { path: [2, 1, 1], isRefund: true }, records: [bank, company, plain.records[2]] };
}

function bankSays(story) {
  if (story.matchingState !== 'done') return { says: 'Not compared yet', notes: [], mark: 'silent' };
  const debits = bankLines(story, 'bank.debit');
  const credits = bankLines(story, 'bank.credit');
  if (debits.length === 0) return { says: 'No money taken', notes: [], mark: 'silent' };
  const notes = [{ at: debits[0].at }];
  if (credits.length > 0) notes.push(`${formatRupees(total(credits))} came back`, { at: credits.at(-1).at });
  return { says: `${formatRupees(total(debits))} taken`, notes, mark: 'ok' };
}

const COMPANY = { paid: ['Payment worked', 'ok'], failed: ['Payment failed', 'bad'], created: ['No answer yet', 'silent'] };
const SHOP = { paid: ['Order paid', 'ok'], failed: ['Order failed', 'bad'], pending: ['Order still waiting', 'silent'] };

function companySays({ payment, events }) {
  const [says, mark] = COMPANY[payment.status];
  return { says, notes: atOf(events, `payment.${payment.status}`), mark };
}

function shopSays({ payment, events }) {
  const [says, mark] = SHOP[payment.orderStatus] ?? ['No such order', 'bad'];
  return { says, notes: atOf(events, `order.${payment.orderStatus}`), mark };
}

function refundSays({ status, updatedAt }) {
  return { says: `Refund ${REFUND_STATUSES[status].toLowerCase()}`, notes: [{ at: updatedAt }], mark: status === 'failed' ? 'bad' : 'ok' };
}

function triesInWords(worked, count) {
  if (count > 2) return `${worked} of ${count} payments worked`;
  return ['Both payments failed', "One worked, one didn't", 'Both payments worked'][worked];
}

function atOf(events, type) {
  const event = events.findLast((one) => one.type === type && !one.missing);
  return event ? [{ at: event.at }] : [];
}

const withBank = ({ records }, bank) => [bank, records[1], records[2]];
// Red is only for what's wrong. A payment that failed before any money moved is not.
const calm = (record) => (record.mark === 'bad' ? { ...record, mark: 'stopped' } : record);
const bankLines = ({ events }, type) => events.filter((event) => event.type === type && !event.missing);
const total = (lines) => lines.reduce((sum, { amountPaise }) => sum + amountPaise, 0);
