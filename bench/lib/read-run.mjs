// Everything the database holds about one run, read with our own SQL: nothing here is borrowed from the server.
export async function readRun(pool, runId) {
  const select = async (sql) => (await pool.query(sql, [runId]))[0];
  return {
    messages: await select(
      `SELECT id, event_id AS eventId, body, state, attempts, last_error AS lastError
       FROM messages WHERE run_id = ? ORDER BY id`,
    ),
    orders: await select(
      `SELECT order_id AS orderId, amount_paise AS amountPaise, status, created_at AS createdAt, updated_at AS updatedAt
       FROM orders WHERE run_id = ? ORDER BY order_id`,
    ),
    payments: await select(
      `SELECT payment_id AS paymentId, order_id AS orderId, amount_paise AS amountPaise, method,
         bank_reference AS bankReference, status, started_at AS startedAt, updated_at AS updatedAt
       FROM payments WHERE run_id = ? ORDER BY payment_id`,
    ),
    refunds: await select(
      `SELECT payment_id AS paymentId, refund_id AS refundId, amount_paise AS amountPaise,
         bank_reference AS bankReference, status, created_at AS createdAt, updated_at AS updatedAt
       FROM refunds WHERE run_id = ? ORDER BY payment_id, refund_id`,
    ),
    bankLines: await select(
      `SELECT line_id AS lineId, direction, amount_paise AS amountPaise, bank_reference AS bankReference,
         posted_at AS postedAt
       FROM bank_lines WHERE run_id = ? ORDER BY line_id`,
    ),
    lineMatches: await select(
      `SELECT line_id AS lineId, payment_id AS paymentId, refund_id AS refundId, matched_by AS matchedBy
       FROM line_matches WHERE run_id = ? ORDER BY line_id`,
    ),
    problems: await select(
      `SELECT problem_no AS problemNo, code, amount_paise AS amountPaise, reason
       FROM problems WHERE run_id = ? ORDER BY problem_no`,
    ),
    entries: await readEntries(pool, runId),
  };
}

// One row for each side of each movement. A movement without sides still gives one row, with no account.
export async function readEntries(pool, runId) {
  const [rows] = await pool.query(
    `SELECT movements.id AS movementId, movements.message_id AS messageId, movements.payment_id AS paymentId,
       movements.refund_id AS refundId, movements.cause, entries.account, entries.amount_paise AS amountPaise
     FROM movements LEFT JOIN entries ON entries.movement_id = movements.id
     WHERE movements.run_id = ? ORDER BY movements.id, entries.account`,
    [runId],
  );
  return rows;
}
