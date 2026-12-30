// The payment list on a large table, before and after indexes:
//   node bench/payment-list.mjs [--large 700000] [--repeats 3] [--plans]
//
// Fills its own database, takes the page's SQL from the server's own code, and times it with each set of indexes. It adds and
// drops the indexes itself. Handling payment messages is timed with each set too, because every index slows down writing.
import { parseArgs } from 'node:util';
import { paymentsRoute } from '../server/src/read/payments.js';
import { makeCursor } from '../server/src/read/query.js';
import { storyRoute } from '../server/src/read/story.js';
import { updatePayment } from '../server/src/worker/update-payment.js';
import { generate } from '../sim/src/generate.js';
import { openBenchDatabase } from './lib/database.mjs';
import { fillRun } from './lib/fill-payments.mjs';
import { cpuInUse, describeMachine } from './lib/machine.mjs';
import { median, readWhole } from './lib/numbers.mjs';

const INDEXES = {
  payments_by_time: '(run_id, started_at, payment_id)',
  payments_of_order: '(run_id, order_id)',
  payments_by_status: '(run_id, status, started_at, payment_id)',
};
// Added one after the other, so each set shows what the last one brings and costs.
const SETS = [
  { name: 'no index', indexes: [] },
  { name: 'by_time', indexes: ['payments_by_time'] },
  { name: 'by_time + of_order', indexes: ['payments_by_time', 'payments_of_order'] },
  { name: 'all three', indexes: ['payments_by_time', 'payments_of_order', 'payments_by_status'] },
];

const MIN_TIMES = 3;
const MAX_TIMES = 50;
const TIME_LIMIT_MS = 2000;
const WRITTEN_PAYMENTS = 500;

const { values: flags } = parseArgs({
  options: {
    large: { type: 'string', default: '700000' },
    repeats: { type: 'string', default: '3' },
    plans: { type: 'boolean', default: false },
  },
});
const large = readWhole(flags, 'large', 5000);
const repeats = readWhole(flags, 'repeats', 1, 50);

// 7 of every 10 payments are in one large run, the rest in 5 middle-sized and 50 small ones. With the normal 700,000 that
// makes 1,000,000 payments. A run from the public button has 1,000, half as many as the small ones here.
const RUNS = [
  { size: 'large', payments: large },
  // No payment here has the status "created", to see what it costs to look for something that isn't there.
  ...Array.from({ length: 5 }, () => ({ size: 'middle', payments: Math.round((large * 2) / 35), created: false })),
  ...Array.from({ length: 50 }, () => ({ size: 'small', payments: Math.round(large / 350) })),
].map((run, i) => ({ ...run, runId: `run_list${String(i).padStart(4, '0')}`, seed: i }));
const total = RUNS.reduce((sum, run) => sum + run.payments, 0);

async function main() {
  const database = await openBenchDatabase();
  let pool;
  try {
    pool = await database.empty();
    // Everything is measured on one connection, because some of the settings belong to the connection.
    const connection = await pool.getConnection();
    console.log(await describeMachine(pool));
    const startedAt = performance.now();
    // The small ones first and last, with the large one in the middle, so its rows aren't all fresh in memory.
    const middle = Math.floor(RUNS.length / 2);
    for (const run of [...RUNS.slice(1, middle), RUNS[0], ...RUNS.slice(middle)]) await fillRun(pool, run);
    await connection.query('ANALYZE TABLE orders, payments, refunds, problems, problem_records, runs');
    console.log(`Filled with ${total} invented payments in ${RUNS.length} runs in ${seconds(startedAt)} s. The large run has ${large}.\n`);

    const cases = await makeCases(pool, connection);
    const writing = await prepareWriting(connection);
    const results = [];
    for (let repeat = 1; repeat <= repeats; repeat += 1) {
      for (const set of SETS) {
        const buildSeconds = await useIndexes(connection, set.indexes);
        const result = { set: set.name, buildSeconds, bytes: await indexBytes(connection), times: new Map() };
        for (const { name, sql, values } of cases) result.times.set(name, await timeQuery(connection, sql, values));
        result.writeMs = await timeWriting(connection, writing);
        results.push(result);
        if (repeat === 1) await collectPlans(connection, cases, set.name);
        console.log(`repeat ${repeat} of ${repeats}, ${set.name}: measured`);
      }
    }
    printTimes(cases, results);
    printCosts(results);
    printPlans(cases);
    connection.release();
    console.log(`\nCPU in use after the end, by everything on this computer: ${await cpuInUse()}`);
  } finally {
    await pool?.end();
    await database.close();
  }
}

const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);

// --- The queries, caught from the server's own routes ---

// Calls a route the way Express would, and keeps every query it sends to the database.
async function catchQueries(pool, route, params, query = {}) {
  const caught = [];
  const listen = (real) => new Proxy(real, {
    get(target, name) {
      const value = target[name];
      if (typeof value !== 'function') return value;
      if (name === 'getConnection') return async () => listen(await target.getConnection());
      return (...args) => {
        if (name === 'query') caught.push({ sql: args[0], values: args[1] });
        return value.apply(target, args);
      };
    },
  });
  let answer;
  await route(listen(pool))({ params, query }, { json: (value) => { answer = value; } });
  return { caught, answer };
}

async function pageQuery(pool, runId, query) {
  const { caught, answer } = await catchQueries(pool, paymentsRoute, { runId }, query);
  const { sql, values } = caught.find((q) => q.sql.includes('FROM payments'));
  return { sql, values, rows: answer.payments.length };
}

// What the search would cost if it compared only the column its text belongs to. The text says which one: pay_ or ord_.
// This is a proposal, not the server's code. When the server's SQL is no longer like this, the row disappears.
const EITHER_ID = '(payments.payment_id = ? OR payments.order_id = ?)';

function withOneId({ name, sql, values, rows }, column) {
  if (!sql.includes(EITHER_ID)) return [];
  const [runId, id, , ...rest] = values;
  return [{ name: `${name}, comparing only ${column}`, rows, plans: {}, sql: sql.replace(EITHER_ID, `payments.${column} = ?`), values: [runId, id, ...rest] }];
}

async function makeCases(pool, connection) {
  const [bigRun, middleRun, smallRun] = ['large', 'middle', 'small'].map((size) => RUNS.find((run) => run.size === size));
  const bigId = bigRun.runId;
  // Three quarters down the list, as if somebody had pressed "next" all the way.
  const [[deep]] = await connection.query(
    `SELECT started_at AS startedAt, payment_id AS paymentId FROM payments
     WHERE run_id = ? ORDER BY started_at DESC, payment_id DESC LIMIT 1 OFFSET ?`,
    [bigId, Math.floor(large * 0.75)],
  );
  const cursor = makeCursor(deep);
  const [[{ orderId, paymentId }]] = await connection.query(
    `SELECT order_id AS orderId, payment_id AS paymentId FROM payments
     WHERE run_id = ? AND started_at <= ? ORDER BY started_at DESC LIMIT 1`,
    [bigId, deep.startedAt],
  );
  const pages = [
    ['page 1', bigId, {}],
    ['page 1, 100 rows', bigId, { limit: '100' }],
    ['deep page', bigId, { cursor }],
    ['status=paid (87%)', bigId, { status: 'paid' }],
    ['status=created (1%)', bigId, { status: 'created' }],
    ['status=created, deep page', bigId, { status: 'created', cursor }],
    ['problem=DEBITED_NOT_CONFIRMED (2%)', bigId, { problem: 'DEBITED_NOT_CONFIRMED' }],
    ['problem=UNMATCHED (0.5%)', bigId, { problem: 'UNMATCHED' }],
    ['problem=UNMATCHED, deep page', bigId, { problem: 'UNMATCHED', cursor }],
    ['q=order id', bigId, { q: orderId }],
    ['q=payment id', bigId, { q: paymentId }],
    [`page 1, run of ${middleRun.payments}`, middleRun.runId, {}],
    [`status=created, none in a run of ${middleRun.payments}`, middleRun.runId, { status: 'created' }],
    [`page 1, run of ${smallRun.payments}`, smallRun.runId, {}],
  ];
  const cases = [];
  for (const [name, runId, query] of pages) cases.push({ name, plans: {}, ...(await pageQuery(pool, runId, query)) });
  const { caught } = await catchQueries(pool, storyRoute, { runId: bigId, paymentId });
  const otherTries = caught.find((q) => q.sql.includes('order_id = ? AND payment_id <> ?'));
  const named = (name) => cases.find((one) => one.name === name);
  cases.push(...withOneId(named('q=order id'), 'order_id'), ...withOneId(named('q=payment id'), 'payment_id'));
  return [...cases, { name: "story page: the order's other payments", plans: {}, rows: null, ...otherTries }];
}

// --- Measuring ---

async function useIndexes(connection, wanted) {
  const [rows] = await connection.query('SHOW INDEX FROM payments');
  const present = new Set(rows.map((row) => row.Key_name));
  for (const name of Object.keys(INDEXES)) {
    if (present.has(name) && !wanted.includes(name)) await connection.query('ALTER TABLE payments DROP INDEX ??', [name]);
  }
  const buildSeconds = {};
  for (const name of wanted.filter((index) => !present.has(index))) {
    const startedAt = performance.now();
    await connection.query(`ALTER TABLE payments ADD INDEX ${name} ${INDEXES[name]}`);
    buildSeconds[name] = Number(seconds(startedAt));
  }
  await connection.query('ANALYZE TABLE payments');
  return buildSeconds;
}

async function indexBytes(connection) {
  // MySQL keeps these numbers for a day unless this session says otherwise.
  await connection.query('SET SESSION information_schema_stats_expiry = 0');
  const [[row]] = await connection.query(
    `SELECT INDEX_LENGTH AS indexes, DATA_LENGTH AS tableItself FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments'`,
  );
  return row;
}

// The first try only fills the memory. After that at least 3 times, and then until it's 50 times or 2 seconds.
async function timeQuery(connection, sql, values) {
  await connection.query(sql, values);
  const times = [];
  const startedAt = performance.now();
  while (times.length < MIN_TIMES || (times.length < MAX_TIMES && performance.now() - startedAt < TIME_LIMIT_MS)) {
    const before = performance.now();
    await connection.query(sql, values);
    times.push(performance.now() - before);
  }
  return median(times);
}

// Real messages for the large run, saved but not handled.
async function prepareWriting(connection) {
  const { runId } = RUNS[0];
  const { messages } = generate({ seed: 1, payments: WRITTEN_PAYMENTS }).data;
  const rows = messages.map((message) => [runId, message.eventId, message.payment.paymentId, JSON.stringify({ ...message, runId })]);
  await connection.query('INSERT INTO messages (run_id, event_id, payment_id, body) VALUES ?', [rows]);
  const [saved] = await connection.query('SELECT id, run_id AS runId, payment_id AS paymentId, body FROM messages ORDER BY id');
  return saved;
}

// Milliseconds for one message, handled by the server's own updatePayment. All in one transaction that is undone at the end,
// so every set starts from the same rows, and waiting for the disk at each commit doesn't hide what an index costs.
async function timeWriting(connection, messages) {
  const runAll = async () => {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    const startedAt = performance.now();
    for (const message of messages) await updatePayment(connection, message);
    const ms = (performance.now() - startedAt) / messages.length;
    await connection.rollback();
    return ms;
  };
  await runAll();
  return median([await runAll(), await runAll(), await runAll()]);
}

async function collectPlans(connection, cases, setName) {
  for (const { sql, values, plans } of cases) {
    const [[row]] = await connection.query(`EXPLAIN ANALYZE ${sql}`, values);
    plans[setName] = row.EXPLAIN;
  }
}

// --- Printing ---

const show = (ms) => (ms < 10 ? ms.toFixed(2) : String(Math.round(ms)));
const middleAndRange = (numbers) => `${show(median(numbers))} (${show(Math.min(...numbers))} to ${show(Math.max(...numbers))})`;
const ofSet = (results, { name }) => results.filter((result) => result.set === name);

function printTable(head, rows) {
  console.log(`| ${head.join(' | ')} |\n|${'---|'.repeat(head.length)}`);
  for (const row of rows) console.log(`| ${row.join(' | ')} |`);
}

function printTimes(cases, results) {
  console.log(`\nMilliseconds for one query, the middle one of ${repeats} repeats (lowest to highest):\n`);
  printTable(['Query', 'Rows', ...SETS.map((set) => set.name)], cases.map(({ name, rows }) => [
    name, rows ?? '-', ...SETS.map((set) => middleAndRange(ofSet(results, set).map((result) => result.times.get(name)))),
  ]));
}

function printCosts(results) {
  const megabytes = (bytes) => (bytes / 2 ** 20).toFixed(0);
  console.log(`\nWhat the indexes cost. The table itself is ${megabytes(results[0].bytes.tableItself)} MB:\n`);
  printTable(['Indexes', 'Size of all, MB', 'Handling one message without the commit, ms', 'Building the last one, s'], SETS.map((set) => {
    const own = ofSet(results, set);
    const last = set.indexes.at(-1);
    return [
      set.name, megabytes(own[0].bytes.indexes), middleAndRange(own.map((result) => result.writeMs)),
      last ? middleAndRange(own.map((result) => result.buildSeconds[last])) : '-',
    ];
  }));
}

// Normally the plan without an index and with the set before the last one. With --plans, all of them.
function printPlans(cases) {
  const shown = flags.plans ? SETS : [SETS[0], SETS[2]];
  console.log('\nThe plans, from EXPLAIN ANALYZE. "actual time" is in ms: first row..last row.');
  for (const { name, plans } of cases) {
    for (const set of shown) console.log(`\n### ${name}, ${set.name}\n\n${plans[set.name].trimEnd()}`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
