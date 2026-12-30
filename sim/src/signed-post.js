import { createHmac } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { SECOND } from './time.js';

const ANSWER_LIMIT_MS = 10 * SECOND;
const FIRST_WAIT_MS = 500;

export class RefusedError extends Error {}
export class NoAnswerError extends Error {}

export function sign(body, secret) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function readJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function postOnce(url, body, secret) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature': sign(body, secret) },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    });
    return { status: response.status, answer: readJson(await response.text()) };
  } catch (error) {
    // Refused, cut off or too slow. We can't know whether the server saved it, so sending it again has to be safe.
    return { status: null, answer: null, reason: error.cause?.code ?? error.name };
  }
}

// Sends until there is a 2xx. A 4xx means the message itself is wrong, so sending it again can't help.
// Returns the answer and how many tries it took. The waits are 0.5, 1, 2, 4... seconds, times `timeScale`.
export async function postSigned(url, value, { secret, maxTries, timeScale }) {
  // Made into bytes once: what we sign and what we send are the same, on every try.
  const body = Buffer.from(JSON.stringify(value));
  for (let tries = 1; ; tries += 1) {
    const { status, answer, reason } = await postOnce(url, body, secret);
    if (status >= 200 && status < 300) return { answer, tries };
    if (status >= 400 && status < 500) {
      throw new RefusedError(`refused with ${status} ${answer?.error?.code ?? ''}`.trim());
    }
    if (tries >= maxTries) throw new NoAnswerError(`no success after ${tries} tries (last: ${status ?? reason})`);
    await wait(FIRST_WAIT_MS * 2 ** (tries - 1) * timeScale);
  }
}
