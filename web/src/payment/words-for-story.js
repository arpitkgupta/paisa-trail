import { formatRupees } from '../lib/money.js';
import { formatDay } from '../lib/time.js';
import { mainProblem } from './picture.js';
import { refundTiming } from './refund-timing.js';
import { readVerdicts } from './verdict.js';

// The headline: an amount, and two short sentences that go on from it.
export function readHeadline(story) {
  const problem = mainProblem(story);
  if (!problem) return headlineWithoutProblem(story);
  const [first, second] = HEADLINES[problem.code]?.(story, problem) ?? ['has a problem.', ''];
  return { amountPaise: problem.amountPaise, first, second };
}

const ORDERS = { failed: 'The order failed.', pending: 'The order is still waiting.', null: 'The shop has no such order.' };

const HEADLINES = {
  DEBITED_NOT_CONFIRMED: ({ payment }) => ['left the account.', ORDERS[payment.orderStatus] ?? 'No order was confirmed.'],
  CONFIRMED_NOT_SETTLED: () => ['was marked as paid.', 'The bank has no record of it.'],
  DOUBLE_DEBIT: ({ payment }, { amountPaise }) => [
    amountPaise === payment.amountPaise ? 'was taken twice.' : 'too much was taken.',
    'There is only one order.',
  ],
  AMOUNT_MISMATCH: () => ['is the difference.', "The records don't show one amount."],
  REFUND_LATE(story, problem) {
    const refund = story.refunds.find(({ refundId }) => problem.refundIds.includes(refundId));
    return [`was due back by ${formatDay(refund.dueAt)}.`, "It hasn't arrived."];
  },
  UNMATCHED: (story, { paymentIds }) => ['may belong here.', paymentIds.length > 1 ? 'Another payment fits it too.' : ''],
};

function headlineWithoutProblem(story) {
  const { payment, events, refunds, matchingState } = story;
  const say = (first, second = '', amountPaise = payment.amountPaise) => ({ amountPaise, first, second });
  if (matchingState === 'waiting') return say('is being checked now.');
  if (matchingState !== 'done') return say("hasn't been checked yet.");

  const [taken, back] = ['bank.debit', 'bank.credit'].map((type) =>
    events.filter((event) => event.type === type && !event.missing).reduce((sum, event) => sum + event.amountPaise, 0),
  );
  if (taken === 0 && payment.status === 'failed') return say('never left the account.', 'The payment failed.');
  if (taken === 0 && payment.status === 'created') return say("hasn't left the account.", "There's no result yet.");
  if (taken > 0 && back >= taken) return say('is back with the customer.');
  const refund = refunds.find((one) => refundTiming(one, story) === 'on_time');
  if (refund) return say(`is due back by ${formatDay(refund.dueAt)}.`, "It's still on time.", refund.amountPaise);
  if (taken > 0 && back === 0 && payment.status === 'paid' && payment.orderStatus === 'paid') return say('went where it should.');
  return say('has no problem on record.');
}

// Where the money is and who has to act: a title and a sentence, only from what the records show.
export function readWhereNow(story) {
  const problem = mainProblem(story);
  const answer = problem && WHERE[problem.code]?.(story, problem);
  if (answer) return { title: answer[0], text: answer[1] };
  const [verdict] = readVerdicts(story);
  return { title: verdict.title ?? "We can't tell.", text: verdict.text };
}

const NEEDS_A_LOOK = 'Someone at the shop has to look at this one.';

const WHERE = {
  DEBITED_NOT_CONFIRMED(story) {
    const refund = story.refunds.at(-1);
    if (!refund) return ["It left the customer's account, and no order was confirmed.", `Nobody has asked for a refund. ${NEEDS_A_LOOK}`];
    const timing = refundTiming(refund, story);
    if (timing === 'on_time') {
      return [
        'It should be on its way back to the customer.',
        `A refund was asked for on ${formatDay(refund.createdAt)} and is due by ${formatDay(refund.dueAt)}. The bank doesn't show it yet.`,
      ];
    }
    if (timing.startsWith('arrived')) return ['Only a part is back with the customer.', NEEDS_A_LOOK];
    if (refund.status === 'failed') return ['Not back with the customer.', `A refund was tried, and it failed. ${NEEDS_A_LOOK}`];
    return ['Not back with the customer.', `A refund was asked for, but it was due by ${formatDay(refund.dueAt)}. ${NEEDS_A_LOOK}`];
  },
  CONFIRMED_NOT_SETTLED: ({ payment }) => [
    'As far as the bank shows, it never moved.',
    `${payment.orderStatus === 'paid' ? 'The shop has an order marked as paid, but' : 'The payment company says paid, but'} there's no money behind it at the bank. The shop has to ask the payment company.`,
  ],
  DOUBLE_DEBIT: (story, { amountPaise }) => [
    `The customer is ${formatRupees(amountPaise)} short.`,
    "The bank took more than one order's worth, and the extra money has not come back. The shop has to see that it does.",
  ],
  AMOUNT_MISMATCH: (story, { amountPaise }) => [
    `${formatRupees(amountPaise)} is unexplained.`,
    'The money moved, but not everyone wrote down the same amount. Someone has to find out which record is right.',
  ],
  REFUND_LATE(story, problem) {
    const refund = story.refunds.find(({ refundId }) => problem.refundIds.includes(refundId));
    const start = `The refund was asked for on ${formatDay(refund.createdAt)}`;
    return [
      'Not back with the customer.',
      refund.status === 'failed'
        ? `${start}, and it failed. The shop has to start a new one.`
        : `${start} and is past its due date. The shop has to chase the payment company.`,
    ];
  },
  UNMATCHED: () => ["We can't tell.", "Paisa Trail doesn't guess with money. It leaves this one for a person to decide."],
};

// The same for a bank entry with no payment.
export function readEntry({ amountPaise, paymentIds, lines: [{ direction }] }) {
  const isBack = direction === 'credit';
  const nobody = isBack ? 'No refund explains it.' : 'No payment explains it.';
  return {
    amountPaise,
    first: isBack ? 'came back to a customer.' : "left a customer's account.",
    second: paymentIds.length === 0 ? nobody : paymentIds.length === 1 ? 'One payment might explain it.' : `${paymentIds.length} payments could explain it.`,
    where: isBack ? 'With a customer, but no record says why.' : 'It left a customer, but no record says what for.',
  };
}
