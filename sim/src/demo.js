// The simulator's side of the public demo. The server starts it as a separate program and reads what it prints.
import { generate } from './generate.js';
import { readProblems, readSummary, waitForCheck } from './read-problems.js';
import { score } from './score.js';
import { sendRun } from './send-run.js';
import { NoAnswerError } from './signed-post.js';

// Somebody is watching, so a late message is a few seconds late, not ten.
const MAX_DELAY_SECONDS = 4;

// Fills a run that exists, waits for its check, and prints { planted } and then { score }.
export async function runDemo({ url, secret, runId, data: dataOptions, sending, print }) {
  // The run's own clock. With another one, the refunds planted as late wouldn't be late.
  const { asOf } = await readSummary(url, runId);
  const { data, answers } = generate({ ...dataOptions, asOf });
  print({ planted: answers.problems.length });

  const { failures } = await sendRun(data, {
    ...sending,
    delivery: { maxDelaySeconds: MAX_DELAY_SECONDS, ...sending.delivery },
    url,
    secret,
    seed: dataOptions.seed,
    existingRunId: runId,
  });
  if (failures.length > 0) throw new NoAnswerError(`${failures.length} messages were not delivered`);
  await waitForCheck(url, runId);
  print({ score: addUp(score(answers.problems, await readProblems(url, runId)).result) });
}

function addUp(result) {
  const total = (name) => Object.values(result).reduce((sum, counts) => sum + counts[name], 0);
  // The page has no word for "found, but with the wrong amount". So it's the right one missed and a wrong one reported.
  const wrong = total('wrongDetails');
  return { found: total('found') - wrong, missed: total('missed') + wrong, falseAlarms: total('falseAlarms') + wrong };
}

// The server and this program share a channel that closes when the server is gone, also when it was killed.
// Without this, the simulator would go on sending to nobody. Started by hand there is no channel.
export function stopWithParent() {
  if (!process.channel) return;
  // There is nothing to save or close. process.exit() crashes Node on Windows while the channel is closing.
  process.once('disconnect', () => process.kill(process.pid, 'SIGKILL'));
  // Listening for it would otherwise keep the finished program open.
  process.channel.unref();
}
