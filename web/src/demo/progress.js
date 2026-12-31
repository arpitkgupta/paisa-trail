import { formatCount } from '../lib/money.js';

// Turns the two answers about a run into the three steps the page shows. `state` is done, now or later, and in a failed
// run also stopped or never.
export function readSteps(run, summary) {
  const { waiting } = summary.messages;
  const { state: matching } = summary.matching;
  const { count } = summary.payments;
  // The check is asked for after the last record is sent, and it waits for the last message to be handled.
  const hasAllArrived = matching === 'done' || (matching === 'waiting' && waiting === 0);

  const steps = [
    {
      name: count < 1000 ? `${formatCount(count)} of 1,000 payments have arrived` : 'All 1,000 payments have arrived',
      doing: 'the payments are arriving',
      detail: arrivingDetail(run, count, hasAllArrived),
      isDone: hasAllArrived,
    },
    {
      name: 'Compare the three records',
      doing: 'comparing the three records of each payment',
      detail: 'For each payment: do the bank, the payment company and the shop say the same thing?',
      isDone: matching === 'done',
    },
    {
      name: 'Keep the ones that disagree',
      doing: 'keeping the payments that disagree',
      detail: 'Those are the problems. The rest disappear.',
      isDone: run.state === 'done',
    },
  ];

  const current = steps.findIndex(({ isDone }) => !isDone);
  const [atCurrent, afterIt] = run.state === 'failed' ? ['stopped', 'never'] : ['now', 'later'];
  return steps.map(({ name, doing, detail }, index) => {
    if (index === current) return { name, doing, detail, state: atCurrent };
    return { name, doing, detail, state: current === -1 || index < current ? 'done' : afterIt };
  });
}

function arrivingDetail(run, count, hasAllArrived) {
  if (run.planted === null) return 'Making the payments and hiding problems in them.';
  if (count < 1000 || hasAllArrived || run.state === 'failed') return 'Each coin is one payment.';
  return 'The payment company is still sending its last updates. This takes a few seconds.';
}

// One short sentence for each step. A screen reader reads it when it changes, so it has no numbers that keep moving.
export function describeProgress(run, steps) {
  if (run.state === 'failed') return 'This run stopped before it was finished.';
  if (run.state === 'done') return `Finished. ${describeFound(run)}.`;
  const current = steps.findIndex(({ state }) => state === 'now');
  return `Step ${current + 1} of ${steps.length}: ${steps[current].doing}.`;
}

export function describeFound({ planted, score }) {
  if (score.missed === 0) return `All ${formatCount(planted)} hidden problems were found`;
  return `${formatCount(score.found)} of ${formatCount(planted)} hidden problems were found, ${formatCount(score.missed)} ${
    score.missed === 1 ? 'was' : 'were'
  } missed`;
}
