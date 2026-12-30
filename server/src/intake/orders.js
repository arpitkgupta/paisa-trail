import { readBatch, sortById } from './batch.js';
import { runNotFound } from './errors.js';
import { readAmount, readChoice, readId, readObject, readTime } from './fields.js';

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
  return { runId, orders: readBatch(body, 'orders', readOrder) };
}

function readOrder(value, name) {
  const order = readObject(value, name);
  const path = `${name}.`;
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
async function saveOrders(pool, runId, orders) {
  const rows = sortById(orders, 'orderId').map((o) => [runId, o.orderId, o.amountPaise, o.status, o.createdAt, o.updatedAt]);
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
