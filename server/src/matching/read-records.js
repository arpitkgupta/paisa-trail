// A run's records from the database, in the shape compareRecords takes.
export async function readRecords(connection, runId) {
  const select = async (sql) => (await connection.query(sql, [runId]))[0];
  return {
    orders: await select('SELECT order_id AS orderId, amount_paise AS amountPaise, status FROM orders WHERE run_id = ?'),
    payments: await select(
      `SELECT payment_id AS paymentId, order_id AS orderId, amount_paise AS amountPaise,
         bank_reference AS bankReference, status, started_at AS startedAt
       FROM payments WHERE run_id = ?`,
    ),
    refunds: await select(
      `SELECT refund_id AS refundId, payment_id AS paymentId, amount_paise AS amountPaise,
         bank_reference AS bankReference, status, created_at AS createdAt
       FROM refunds WHERE run_id = ?`,
    ),
    lines: await select(
      `SELECT line_id AS lineId, direction, amount_paise AS amountPaise,
         bank_reference AS bankReference, posted_at AS postedAt
       FROM bank_lines WHERE run_id = ?`,
    ),
  };
}
