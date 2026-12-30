// The messages table is the queue. These are the only ways a message moves through it.

const MAX_ATTEMPTS = 5;

// Takes one message that is due. SKIP LOCKED passes over the ones other workers are holding.
// The index is named because without it MySQL could read, and lock, every waiting message.
export async function claimMessage(connection) {
  const [[message]] = await connection.query(
    `SELECT id, run_id AS runId, payment_id AS paymentId, body
     FROM messages FORCE INDEX (messages_queue)
     WHERE state = 'waiting' AND next_attempt_at <= NOW(3)
     ORDER BY next_attempt_at, id
     LIMIT 1
     FOR UPDATE SKIP LOCKED`,
  );
  return message;
}

// Milliseconds until the next waiting message is due, or null when nothing waits. Zero or less means one is due but
// another worker is holding it.
export async function nextDueIn(pool) {
  const [[{ ms }]] = await pool.query(
    `SELECT TIMESTAMPDIFF(MICROSECOND, NOW(3), MIN(next_attempt_at)) DIV 1000 AS ms
     FROM messages WHERE state = 'waiting'`,
  );
  return ms;
}

export async function markDone(connection, id) {
  await connection.query(
    `UPDATE messages SET state = 'done', attempts = attempts + 1, last_error = NULL, finished_at = NOW(3)
     WHERE id = ?`,
    [id],
  );
}

// Runs after the failed transaction is undone, so by now another worker may have finished this message.
// "state = 'waiting'" leaves it alone then.
// MySQL sets the columns from top to bottom, so `attempts` is the old value until the last line.
export async function recordFailure(pool, id, error) {
  await pool.query(
    `UPDATE messages SET
       state = IF(attempts + 1 >= ?, 'parked', 'waiting'),
       next_attempt_at = NOW(3) + INTERVAL ELT(attempts + 1, 1, 5, 25, 125, 0) SECOND,
       last_error = ?,
       attempts = attempts + 1
     WHERE id = ? AND state = 'waiting'`,
    [MAX_ATTEMPTS, errorCode(error), id],
  );
}

// Only a code is kept. An error's message can quote the payment message.
function errorCode(error) {
  return /^[A-Z][A-Z0-9_]{0,99}$/.test(error?.code) ? error.code : 'UNEXPECTED_ERROR';
}
