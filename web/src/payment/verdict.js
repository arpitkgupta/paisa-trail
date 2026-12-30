import { formatRupees } from '../lib/money.js';
import { formatTime } from '../lib/time.js';
import { refundTiming } from './refund-timing.js';

const SAYS = { paid: 'paid', failed: 'failed', created: 'started, with no result yet' };

// The top of the page: what happened, and where the money is now. Each has a title and one or two plain sentences.
export function readVerdicts(story) {
  if (story.problems.length > 0) {
    return story.problems.map((problem) => ({ code: problem.code, text: problem.reason, tone: 'bad' }));
  }
  if (story.matchingState !== 'done') return [notChecked(story)];
  return [noProblem(story)];
}

function notChecked({ payment, matchingState }) {
  const order = payment.orderStatus ? `The shop's order says ${payment.orderStatus}` : 'The shop has no such order';
  return {
    title: matchingState === 'waiting' ? 'Checking now' : 'Not checked yet',
    text:
      `The payment company says ${SAYS[payment.status]}. ${order}. ` +
      (matchingState === 'waiting'
        ? 'We are comparing this with the bank now, and this page updates by itself.'
        : "Nobody has compared this with the bank yet, so we can't say where the money is."),
    tone: 'open',
  };
}

function noProblem(story) {
  const taken = bankTotal(story.events, 'bank.debit');
  const back = bankTotal(story.events, 'bank.credit');
  const text = taken === 0 ? nothingTaken(story) : moneyTaken(story, taken, back);
  return text ? { title: 'No problem found', text, tone: 'good' } : UNCLEAR;
}

// The check found nothing, yet the records don't show why it's fine. Saying "fine" would be a guess.
const UNCLEAR = {
  title: 'No problem found',
  text: 'The last check found no problem, but the records below may have changed since. Check this run again to be sure.',
  tone: 'open',
};

function nothingTaken({ payment, otherPaymentIds }) {
  if (payment.status === 'paid') return null;
  const start =
    payment.status === 'failed'
      ? "The payment didn't go through, and no money left the customer's account."
      : "The customer started paying, but there's no result yet. No money has left their account.";
  return payment.orderStatus === 'paid' && otherPaymentIds.length > 0
    ? `${start} The order was paid with another try.`
    : start;
}

function moneyTaken(story, taken, back) {
  const { payment } = story;
  if (back >= taken) {
    const start =
      payment.status === 'failed' ? `The payment failed after the bank took ${formatRupees(taken)}.` : 'The payment was refunded.';
    return `${start} All of the money is back in the customer's account.`;
  }
  if (payment.orderStatus !== 'paid') return null;

  const onItsWay = nextRefund(story);
  if (onItsWay) {
    return (
      `The order was paid, and then a refund was requested. ${formatRupees(onItsWay.amountPaise)} is due back in the ` +
      `customer's account by ${formatTime(onItsWay.dueAt)}.`
    );
  }
  if (story.refunds.some((refund) => refundTiming(refund, story) === 'failed')) {
    return 'The order was paid, and then a refund was requested, but it failed. The money is still with the payment company.';
  }
  if (back > 0) {
    return `The order was paid, and ${formatRupees(back)} of it was refunded. That part is back in the customer's account.`;
  }
  if (payment.status !== 'paid') return null;
  return `The bank took ${formatRupees(taken)} from the customer, and the shop's order is paid. The money is with the payment company.`;
}

function nextRefund(story) {
  return story.refunds.find((refund) => refundTiming(refund, story) === 'on_time');
}

function bankTotal(events, type) {
  return events
    .filter((event) => event.type === type && !event.missing)
    .reduce((sum, event) => sum + event.amountPaise, 0);
}
