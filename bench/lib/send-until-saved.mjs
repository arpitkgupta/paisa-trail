// Plays the payment company: sends each message until it gets a 2xx, and remembers every answer.
import { setTimeout as wait } from 'node:timers/promises';
import { sign } from '../../sim/src/signed-post.js';

const ANSWER_LIMIT_MS = 10_000;
const TRY_AGAIN_MS = 40;
const GIVE_UP_MS = 120_000;

export function createSender({ url, secret }) {
  // Requests that got no answer, so nobody but the server's database knows whether they were saved.
  let cutOff = 0;

  // A 4xx is never right here, so it stops everything. Anything else that isn't a 2xx is sent again, as the contract says.
  async function post(address, value) {
    const body = JSON.stringify(value);
    const giveUpAt = performance.now() + GIVE_UP_MS;
    while (performance.now() < giveUpAt) {
      try {
        const response = await fetch(`${url}${address}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Signature': sign(body, secret) },
          body,
          signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
        });
        const answer = await response.json();
        if (response.ok) return answer;
        if (response.status < 500) throw new RefusedError(`${address} was refused: ${response.status} ${answer.error?.code}`);
      } catch (error) {
        if (error instanceof RefusedError) throw error;
        if (error.cause?.code !== 'ECONNREFUSED') cutOff += 1;
      }
      await wait(TRY_AGAIN_MS);
    }
    throw new Error(`${address} got no 2xx in ${GIVE_UP_MS / 1000} seconds`);
  }

  // `deliveries` come from the simulator's plan, sorted by dueMs. `onAccepted` hears how many were answered so far.
  async function sendMessages(runId, deliveries, { inFlight, timeScale, onAccepted = () => {} }) {
    const answers = new Map();
    const startedAt = performance.now();
    let next = 0;
    let accepted = 0;

    async function sendNext() {
      while (next < deliveries.length) {
        const { message, dueMs } = deliveries[next];
        next += 1;
        const early = dueMs * timeScale - (performance.now() - startedAt);
        if (early > 0) await wait(early);
        const { duplicate } = await post('/webhooks/payments', { ...message, runId });
        const answer = answers.get(message.eventId) ?? { accepted: 0, saidNew: 0 };
        answer.accepted += 1;
        if (!duplicate) answer.saidNew += 1;
        answers.set(message.eventId, answer);
        accepted += 1;
        onAccepted(accepted, answers);
      }
    }
    await Promise.all(Array.from({ length: inFlight }, sendNext));
    return answers;
  }

  async function sendBatches(address, runId, listName, records) {
    for (let start = 0; start < records.length; start += 500) {
      await post(address, { runId, [listName]: records.slice(start, start + 500) });
    }
  }

  return { post, sendMessages, sendBatches, get cutOff() { return cutOff; } };
}

class RefusedError extends Error {}
