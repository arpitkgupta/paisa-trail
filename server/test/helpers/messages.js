import { setTimeout as sleep } from 'node:timers/promises';

// Puts messages in the queue directly, the way the intake endpoint would.
export async function saveMessages(pool, messages) {
  const rows = messages.map((m) => [m.runId, m.eventId, m.payment.paymentId, Buffer.from(JSON.stringify(m))]);
  await pool.query('INSERT INTO messages (run_id, event_id, payment_id, body) VALUES ?', [rows]);
}

export async function messageRows(pool) {
  const [rows] = await pool.query('SELECT * FROM messages ORDER BY id');
  return rows;
}

// Waits for something another connection or process does. Fails loudly instead of hanging.
export async function until(what, isTrue, timeoutMs = 10_000) {
  const giveUp = Date.now() + timeoutMs;
  while (!(await isTrue())) {
    if (Date.now() > giveUp) throw new Error(`Waited ${timeoutMs} ms for: ${what}`);
    await sleep(10);
  }
}

// A gate: code waits at `opened` until the test calls open().
export function gate() {
  const { promise: opened, resolve: open } = Promise.withResolvers();
  return { opened, open };
}
