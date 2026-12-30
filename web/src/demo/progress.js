import { formatCount } from '../lib/money.js';

// Turns the two answers about a run into the four steps the page shows. `state` is done, now or later, and in a failed run also
// stopped or never.
export function readSteps(run, summary) {
  const { waiting, done, parked } = summary.messages;
  const { state: matching } = summary.matching;
  const received = waiting + done + parked;
  // The check is asked for after the last record is sent, and it waits for the last message to be handled.
  const isReceived = matching === 'done' || (matching === 'waiting' && waiting === 0);

  const steps = [
    {
      name: 'Broken on purpose',
      doing: 'making the payments and breaking some of them',
      detail: run.planted === null
        ? 'Making 1,000 simulated payments, with problems hidden among them.'
        : `${formatCount(run.planted)} problems hidden among 1,000 simulated payments.`,
      isDone: run.planted !== null,
    },
    {
      name: 'Messages received',
      doing: 'receiving the payment messages',
      detail: received === 0
        ? 'Messages from the payment company, saying what happened to each payment.'
        : `${formatCount(received)} messages from the payment company, ${received === done ? 'all' : formatCount(done)} handled.`,
      isDone: isReceived,
    },
    {
      name: 'Records compared',
      doing: 'comparing the records',
      detail: "The shop's orders, the payment company's messages and the bank's statement, side by side.",
      isDone: matching === 'done',
    },
    {
      name: 'Problems found',
      doing: 'checking the result against what was hidden',
      detail: matching === 'done'
        ? `${formatCount(countProblems(summary))} places where the records disagree or money is late.`
        : 'Where the records disagree, or money is late.',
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

const countProblems = ({ problems }) => problems.reduce((sum, { count }) => sum + count, 0);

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
