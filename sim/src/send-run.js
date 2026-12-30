import { setTimeout as wait } from 'node:timers/promises';
import { OptionsError } from './options.js';
import { planDeliveries } from './plan-deliveries.js';
import { NoAnswerError, RefusedError, postSigned } from './signed-post.js';

const RECORDS_PER_BATCH = 500;

export const SENDING_DEFAULTS = {
  // How many messages may be waiting for an answer at the same time.
  inFlight: 10,
  maxTries: 5,
  // 1 is real time, 0.1 is ten times faster, 0 doesn't wait at all. The order stays the same.
  timeScale: 1,
};

function checkSending({ inFlight, maxTries, timeScale }) {
  if (!Number.isInteger(inFlight) || inFlight < 1 || inFlight > 200) {
    throw new OptionsError('inFlight must be a whole number from 1 to 200');
  }
  if (!Number.isInteger(maxTries) || maxTries < 1 || maxTries > 20) {
    throw new OptionsError('maxTries must be a whole number from 1 to 20');
  }
  if (!(timeScale >= 0 && timeScale <= 10)) throw new OptionsError('timeScale must be a number from 0 to 10');
}

async function startRun(url, run, settings) {
  // If the answer to a first try got lost, a second try leaves an empty run behind. That harms nothing.
  const { answer } = await postSigned(`${url}/feeds/runs`, run, settings);
  if (typeof answer?.runId !== 'string') throw new NoAnswerError(`${url} answered, but not with a run id`);
  return answer.runId;
}

async function sendBatches(address, runId, listName, records, settings) {
  for (let start = 0; start < records.length; start += RECORDS_PER_BATCH) {
    const batch = records.slice(start, start + RECORDS_PER_BATCH);
    await postSigned(address, { runId, [listName]: batch }, settings);
  }
}

// Several senders share one list. Each takes the next delivery, waits until it's due and sends it. The list is sorted by
// time, so nobody waits while another message is already due. A sender that is retrying keeps its place, which slows
// the sending down when the server is in trouble.
async function sendMessages(url, runId, deliveries, settings) {
  const startedAt = performance.now();
  const result = { delivered: 0, answeredDuplicate: 0, sentAgain: 0, failures: [] };
  let nextIndex = 0;

  async function sendOne({ message, dueMs }) {
    const waitMs = dueMs * settings.timeScale - (performance.now() - startedAt);
    if (waitMs > 0) await wait(waitMs);
    try {
      const { answer, tries } = await postSigned(`${url}/webhooks/payments`, { ...message, runId }, settings);
      result.delivered += 1;
      result.sentAgain += tries - 1;
      if (answer?.duplicate) result.answeredDuplicate += 1;
    } catch (error) {
      if (!(error instanceof RefusedError || error instanceof NoAnswerError)) throw error;
      result.failures.push({ eventId: message.eventId, reason: error.message });
    }
  }

  async function sender() {
    while (nextIndex < deliveries.length) {
      const delivery = deliveries[nextIndex];
      nextIndex += 1;
      await sendOne(delivery);
    }
  }

  await Promise.all(Array.from({ length: settings.inFlight }, sender));
  return result;
}

// Starts a run on the server, or uses the one given as `existingRunId`. Sends it the orders, the messages and the bank's statement, and asks for the three to be
// compared. The check is asked for last, so nothing is missing from it. `onRunStarted` hears the run id first, so the page can be opened while messages are still going out.
export async function sendRun(data, { url, secret, seed, delivery, existingRunId, onRunStarted = () => {}, ...given }) {
  const settings = { ...SENDING_DEFAULTS, ...given, secret };
  checkSending(settings);
  const deliveries = planDeliveries(data.messages, seed, delivery);
  const runId = existingRunId ?? await startRun(url, data.run, settings);
  onRunStarted(runId);
  await sendBatches(`${url}/feeds/orders`, runId, 'orders', data.orders, settings);
  const result = await sendMessages(url, runId, deliveries, settings);
  await sendBatches(`${url}/feeds/bank-lines`, runId, 'lines', data.bankLines, settings);
  await postSigned(`${url}/feeds/check`, { runId }, settings);
  return { runId, planned: deliveries.length, ...result };
}
