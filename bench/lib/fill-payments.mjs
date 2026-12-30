// Fills the tables the payment list reads. Invented rows with the simulator's kind of ids: no story behind them, only the
// right shape, sizes and shares. They're added in the order payments start, with random ids, as they would arrive.
import { createRandom } from '../../sim/src/random.js';
import { DEFAULTS } from '../../sim/src/options.js';

const ROWS_PER_INSERT = 2000;
const AS_OF = Date.parse(DEFAULTS.asOf);
const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;

const TABLES = {
  orders: 'run_id, order_id, amount_paise, status, created_at, updated_at',
  payments: 'run_id, payment_id, order_id, amount_paise, method, bank_reference, status, started_at, updated_at',
  refunds: 'run_id, refund_id, payment_id, amount_paise, bank_reference, status, created_at, updated_at',
  problems: 'run_id, problem_no, code, amount_paise, reason',
  problem_records: 'run_id, problem_no, kind, record_id',
};

// Shares close to the simulator's: 1% stay "created", 12% fail, 5% of orders have a second try, 5% of payments a refund.
export async function fillRun(pool, { runId, payments, seed, created = true }) {
  const random = createRandom(`list ${seed}`);
  await pool.query(
    "INSERT INTO runs (id, label, as_of, matching_state, matched_at, money_at_risk_paise) VALUES (?, ?, ?, 'done', NOW(3), 0)",
    [runId, `list of ${payments}`, new Date(AS_OF)],
  );
  const codes = Object.entries(DEFAULTS.rates);
  let problemNo = 0;
  let lastOrderId;
  for (let done = 0; done < payments; done += ROWS_PER_INSERT) {
    const rows = { orders: [], payments: [], refunds: [], problems: [], problem_records: [] };
    for (let i = done; i < Math.min(done + ROWS_PER_INSERT, payments); i += 1) {
      const startedAt = new Date(AS_OF - HISTORY_MS + Math.floor((i / payments) * HISTORY_MS));
      const endedAt = new Date(startedAt.getTime() + random.whole(5_000, 60_000));
      const paymentId = `pay_${random.letters(10)}`;
      const amountPaise = random.whole(100, 500_000);
      const chosen = random.whole(1, 100);
      const status = chosen === 1 && created ? 'created' : chosen <= 13 ? 'failed' : 'paid';
      if (!lastOrderId || !random.chance(0.05)) {
        lastOrderId = `ord_${random.letters(10)}`;
        rows.orders.push([runId, lastOrderId, amountPaise, status === 'created' ? 'pending' : status, startedAt, endedAt]);
      }
      const method = random.pick(['upi', 'upi', 'upi', 'card', 'netbanking']);
      const reference = status === 'paid' ? random.digits(12) : null;
      rows.payments.push([runId, paymentId, lastOrderId, amountPaise, method, reference, status, startedAt, endedAt]);
      if (random.chance(0.05)) {
        rows.refunds.push([runId, `rfd_${random.letters(10)}`, paymentId, amountPaise, null, 'created', endedAt, endedAt]);
      }
      const code = pickCode(codes, random);
      if (code) {
        problemNo += 1;
        rows.problems.push([runId, problemNo, code, amountPaise, 'An invented problem, only for measuring.']);
        rows.problem_records.push([runId, problemNo, 'payment', paymentId], [runId, problemNo, 'order', lastOrderId]);
      }
    }
    await insertAll(pool, rows);
  }
}

function pickCode(codes, random) {
  let left = random.whole(1, 10_000) / 10_000;
  for (const [code, rate] of codes) {
    left -= rate;
    if (left <= 0) return code;
  }
  return null;
}

// One transaction for each batch, so MySQL writes to the disk once and not five times.
async function insertAll(pool, rows) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const [table, columns] of Object.entries(TABLES)) {
      if (rows[table].length > 0) await connection.query(`INSERT INTO ${table} (${columns}) VALUES ?`, [rows[table]]);
    }
    await connection.commit();
  } finally {
    connection.release();
  }
}
