import { runNotFound } from './errors.js';
import { check, readAmount, readChoice, readId, readObject, readTime } from './fields.js';

const MAX_ORDERS = 500;

export function saveOrdersRoute(pool) {
  return async (req, res) => {
    const { runId, orders } = readOrders(req.json);
    await saveOrders(pool, runId, orders);
    res.json({ received: orders.length });
  };
}

function readOrders(json) {
  const body = readObject(json, 'The body');
  const runId = readId(body, 'runId', 'run_');
  const count = Array.isArray(body.orders) ? body.orders.length : 0;
  check(count >= 1 && count <= MAX_ORDERS, 'orders', `must be a list of 1 to ${MAX_ORDERS} orders`);
  return { runId, orders: body.orders.map(readOrder) };
}

function readOrder(value, index) {
  const order = readObject(value, `orders[${index}]`);
  const path = `orders[${index}].`;
  return {
    orderId: readId(order, 'orderId', 'ord_', path),
    amountPaise: readAmount(order, 'amountPaise', path),
    status: readChoice(order, 'status', ['pending', 'paid', 'failed'], path),
    createdAt: readTime(order, 'createdAt', path),
    updatedAt: readTime(order, 'updatedAt', path),
  };
}

// One statement, so the whole batch is saved or none of it.
// MySQL sets the columns from top to bottom, so updated_at must come last: the lines above compare with its old value.
// Sorted, so that two batches with the same orders lock them in the same order and can't deadlock.
async function saveOrders(pool, runId, orders) {
  const sorted = orders.toSorted((a, b) => (a.orderId < b.orderId ? -1 : a.orderId > b.orderId ? 1 : 0));
  const rows = sorted.map((o) => [runId, o.orderId, o.amountPaise, o.status, o.createdAt, o.updatedAt]);
  try {
    await pool.query(
      `INSERT INTO orders (run_id, order_id, amount_paise, status, created_at, updated_at)
       VALUES ? AS new
       ON DUPLICATE KEY UPDATE
         amount_paise = IF(new.updated_at > orders.updated_at, new.amount_paise, orders.amount_paise),
         status = IF(new.updated_at > orders.updated_at, new.status, orders.status),
         created_at = IF(new.updated_at > orders.updated_at, new.created_at, orders.created_at),
         updated_at = GREATEST(new.updated_at, orders.updated_at)`,
      [rows],
    );
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') throw runNotFound();
    throw error;
  }
}
