import crypto from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../../src/app.js';

export const TEST_SECRET = 'only-for-tests-and-not-a-real-secret';

// Starts the API on a free port for one test and returns its address.
export async function startServer(t, options) {
  const server = createApp({ webhookSecret: TEST_SECRET, ...options }).listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  return `http://localhost:${server.address().port}`;
}

export const sign = (body, secret = TEST_SECRET) =>
  `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

// Sends a body the way the payment company does. Text and bytes are sent as they are, anything else as JSON.
export async function send(url, content, { signature, headers } = {}) {
  const body = typeof content === 'string' || content instanceof Uint8Array ? content : JSON.stringify(content);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Signature': signature ?? sign(body), ...headers },
    body,
  });
  return { status: response.status, body: await response.json() };
}
