// The crash test: node bench/crash.mjs [--seed 1] [--payments 1000] [--kills 40]
//
// Sends the same simulated payments twice: once calmly, once while the server and a worker are killed again and again.
// Then it checks, from the outside, that nothing was lost or counted twice. Ends with exit code 1 when something was.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import { generate } from '../sim/src/generate.js';
import { planDeliveries } from '../sim/src/plan-deliveries.js';
import { createRandom } from '../sim/src/random.js';
import { readProblems, waitForCheck } from '../sim/src/read-problems.js';
import { score } from '../sim/src/score.js';
import { openBenchDatabase } from './lib/database.mjs';
import { accountTotals, compareRuns, findFaults } from './lib/find-faults.mjs';
import { readWhole } from './lib/numbers.mjs';
import { childEnv, checkPortIsFree, SERVER_FOLDER, startProcess, waitUntilHealthy } from './lib/processes.mjs';
import { readEntries, readRun } from './lib/read-run.mjs';
import { createSender } from './lib/send-until-saved.mjs';

const IN_FLIGHT = 20;
const HANDLING_LIMIT_MS = 180_000;
// The longest wait between "now kill it" and the kill, so kills land anywhere in the handling of a message.
const LONGEST_FUSE_MS = 60;
const CHECK_KILLS = 5;

const { values: flags } = parseArgs({
  options: {
    seed: { type: 'string', default: '1' },
    payments: { type: 'string', default: '1000' },
    kills: { type: 'string', default: '40' },
    port: { type: 'string', default: '5287' },
    // Another copy of the server folder. prove-crash-test.mjs uses it to test a broken one.
    server: { type: 'string', default: SERVER_FOLDER },
  },
});
const seed = readWhole(flags, 'seed', 0);
const payments = readWhole(flags, 'payments', 10);
const kills = readWhole(flags, 'kills', 1);
const port = readWhole(flags, 'port', 1);
const serverFolder = path.resolve(flags.server);

const url = `http://localhost:${port}`;
const secret = randomBytes(32).toString('hex');
const settings = { port, secret };
const random = createRandom(`kills ${seed}`);
const sender = createSender({ url, secret });

// The API with its four workers, and one more worker on its own.
const PROGRAMS = { server: 'src/index.js', worker: 'src/worker/run.js' };
const programs = {};

function start(name) {
  programs[name] = startProcess(path.join(serverFolder, PROGRAMS[name]), settings);
}
const kill = (names) => Promise.all(names.map((name) => programs[name].kill()));

async function restart(names) {
  names.forEach(start);
  if (names.includes('server')) await waitUntilHealthy(url, programs.server);
}

async function main() {
  const { data, answers: planted } = generate({ seed, payments });
  await checkPortIsFree(port);
  const database = await openBenchDatabase();
  let pool;
  try {
    pool = await database.empty(path.join(serverFolder, 'migrations'));
    await restart(['server', 'worker']);
    console.log(`Simulated payments: ${payments}, seed ${seed}. Messages: ${data.messages.length}.`);

    // Without crashes, every message once and in order.
    const calm = await runCalmly(pool, data);
    const crashed = await runWithCrashes(pool, data);

    const faults = [
      ...(await judge(pool, data, planted, calm)).map((fault) => `without crashes: ${fault}`),
      ...(await judge(pool, data, planted, crashed)),
      ...crashed.faults,
      ...compareRuns(await readRun(pool, calm.runId), await readRun(pool, crashed.runId)),
      ...(await checkMoneyRecords()),
    ];
    await report(pool, crashed, faults);
  } finally {
    await Promise.all(Object.values(programs).map((program) => (program.hasEnded ? null : program.kill())));
    await pool?.end();
    await database.close();
  }
}

async function runCalmly(pool, data) {
  const { runId } = await sender.post('/feeds/runs', data.run);
  await sender.sendBatches('/feeds/orders', runId, 'orders', data.orders);
  const deliveries = data.messages.map((message) => ({ message, dueMs: 0 }));
  const answers = await sender.sendMessages(runId, deliveries, { inFlight: IN_FLIGHT, timeScale: 0 });
  await sender.sendBatches('/feeds/bank-lines', runId, 'lines', data.bankLines);
  await sender.post('/feeds/check', { runId });
  await waitForCheck(url, runId, { limitMs: HANDLING_LIMIT_MS });
  return { runId, answers };
}

// The kill points are numbers of answered messages, chosen by the seed. So the same seed sends the same messages and
// kills at the same points, give or take what the processes were doing in that millisecond.
async function runWithCrashes(pool, data) {
  const { runId } = await sender.post('/feeds/runs', data.run);
  await sender.sendBatches('/feeds/orders', runId, 'orders', data.orders);

  const deliveries = planDeliveries(data.messages, seed);
  const killPoints = Array.from({ length: kills }, () => random.whole(1, deliveries.length - 1)).sort((a, b) => a - b);
  const counts = { messagesSent: deliveries.length, server: 0, worker: 0, withBacklog: 0, checksCut: 0 };
  const savedUnanswered = new Set();
  const watch = createWatch(pool, runId);
  const cutOffBefore = sender.cutOff;

  let accepted = 0;
  let answers = new Map();
  let wake = () => {};
  const killing = (async () => {
    for (const point of killPoints) {
      while (accepted < point) await new Promise((resolve) => { wake = resolve; });
      await wait(random.whole(0, LONGEST_FUSE_MS));
      const names = random.pick([['server'], ['server'], ['worker'], ['server', 'worker']]);
      await kill(names);
      for (const name of names) counts[name] += 1;
      const { waiting, unanswered } = await watch.look(answers);
      if (waiting > 0) counts.withBacklog += 1;
      if (names.includes('server')) unanswered.forEach((eventId) => savedUnanswered.add(eventId));
      await restart(names);
    }
  })();
  const sending = sender.sendMessages(runId, deliveries, {
    inFlight: IN_FLIGHT,
    timeScale: 0.5,
    onAccepted(count, soFar) {
      accepted = count;
      answers = soFar;
      wake();
    },
  });
  // If either one fails, the other can't be waited for.
  await Promise.all([sending, killing]);
  await sender.sendBatches('/feeds/bank-lines', runId, 'lines', data.bankLines);
  await sender.post('/feeds/check', { runId });

  await killDuringCheck(pool, runId, counts);
  const stuck = await waitUntilHandled(pool, runId);
  if (!stuck) await waitForCheck(url, runId, { limitMs: HANDLING_LIMIT_MS });
  await watch.look(answers);
  counts.savedUnanswered = savedUnanswered.size;
  counts.cutOff = sender.cutOff - cutOffBefore;
  return { runId, answers, counts, faults: watch.faults };
}

// Looks into the database right after a kill, before anything is restarted. What's lost now could otherwise be hidden by a
// repeat that arrives later.
function createWatch(pool, runId) {
  const earlier = new Map();
  const faults = new Set();
  return {
    get faults() {
      return [...faults];
    },
    async look(answers) {
      const accepted = [...answers.keys()];
      const [rows] = await pool.query('SELECT event_id AS eventId, state FROM messages WHERE run_id = ?', [runId]);
      const saved = new Set(rows.map((row) => row.eventId));
      for (const eventId of accepted) {
        if (!saved.has(eventId)) faults.add(`LOST AT A CRASH: message ${eventId} got a 2xx and wasn't saved`);
      }
      const now = new Map((await readEntries(pool, runId)).map((e) => [`${e.movementId} ${e.account}`, JSON.stringify(e)]));
      for (const [key, entry] of earlier) {
        if (now.get(key) !== entry) faults.add(`CHANGED: money record ${key} was edited or deleted`);
      }
      for (const [key, entry] of now) earlier.set(key, entry);
      return {
        waiting: rows.filter((row) => row.state === 'waiting').length,
        unanswered: [...saved].filter((eventId) => !answers.has(eventId)),
      };
    },
  };
}

// The comparison of the records takes a fraction of a second, so it gets its own kills.
async function killDuringCheck(pool, runId, counts) {
  if (await waitUntilHandled(pool, runId)) return;
  for (let i = 0; i < CHECK_KILLS; i += 1) {
    await sender.post('/feeds/check', { runId });
    await wait(random.whole(0, 2 * LONGEST_FUSE_MS));
    await kill(['server', 'worker']);
    counts.server += 1;
    counts.worker += 1;
    const [[run]] = await pool.query('SELECT matching_state AS state FROM runs WHERE id = ?', [runId]);
    if (run.state === 'waiting') counts.checksCut += 1;
    await restart(['server', 'worker']);
  }
}

// Returns how many messages are still waiting when the time is up: 0 when all went well.
async function waitUntilHandled(pool, runId) {
  const giveUpAt = performance.now() + HANDLING_LIMIT_MS;
  for (;;) {
    const [[{ waiting }]] = await pool.query(
      "SELECT COUNT(*) AS waiting FROM messages WHERE run_id = ? AND state = 'waiting'",
      [runId],
    );
    if (waiting === 0 || performance.now() > giveUpAt) return waiting;
    await wait(100);
  }
}

async function judge(pool, data, planted, { runId, answers }) {
  const faults = findFaults({ sent: data, runId, answers, seen: await readRun(pool, runId) });
  const [[{ waiting }]] = await pool.query(
    "SELECT COUNT(*) AS waiting FROM messages WHERE run_id = ? AND state = 'waiting'",
    [runId],
  );
  // With messages still waiting there is no check to score, and they are already reported.
  if (waiting > 0) return faults;
  const { mistakes } = score(planted.problems, await readProblems(url, runId));
  return [...faults, ...mistakes.map((mistake) => `MATCHING: ${mistake}`)];
}

// The project's own check of the money records, run the way a person would run it.
async function checkMoneyRecords() {
  try {
    await promisify(execFile)(process.execPath, [path.join(serverFolder, 'src/ledger/check.js')], { env: childEnv(settings) });
    return [];
  } catch (error) {
    return (error.stdout || error.stderr || error.message).trim().split('\n').map((line) => `CHECK-MONEY: ${line}`);
  }
}

async function report(pool, { runId, counts }, faults) {
  const seen = await readRun(pool, runId);
  const totals = accountTotals(seen.entries);
  const [[{ gaps }]] = await pool.query(
    `SELECT MAX(id) - MIN(id) + 1 - COUNT(*) AS gaps FROM movements WHERE run_id = ?`,
    [runId],
  );
  const problemCounts = Object.groupBy(seen.problems, (problem) => problem.code);
  console.log(`
Killed: the API with its 4 workers ${counts.server} times, the separate worker ${counts.worker} times.
  ${counts.withBacklog} of the first ${kills} kills came while messages were waiting to be handled.
  ${counts.cutOff} requests were cut off without an answer. At the kills, ${counts.savedUnanswered} messages were saved but not answered yet.
  ${gaps} money movements were begun and undone.
  ${counts.checksCut} of ${CHECK_KILLS} kills aimed at the comparison of the records came before it was finished.
Sent: ${counts.messagesSent} deliveries of ${seen.messages.length} messages, with repeats, delays and wrong order.
Handled: ${seen.messages.filter((m) => m.state === 'done').length}, of which ${seen.messages.filter((m) => m.attempts > 1).length} needed a second try after an error.
Payments: ${seen.payments.length}. Refunds: ${seen.refunds.length}. Problems found: ${Object.entries(problemCounts).map(([code, list]) => `${code} ${list.length}`).join(', ')}.
Money, in paise: customer ${totals.customer}, payment company ${totals.payment_company}, on the way back ${totals.on_the_way_back}.
`);
  if (faults.length === 0) {
    console.log('PASSED. Nothing lost, nothing counted twice, and the same result as without crashes.');
    return;
  }
  process.exitCode = 1;
  const kinds = Map.groupBy(faults, (fault) => fault.replace('without crashes: ', '').split(':')[0]);
  console.log(`FAILED with ${faults.length} faults: ${[...kinds].map(([kind, list]) => `${kind} ${list.length}`).join(', ')}`);
  for (const list of kinds.values()) {
    console.log(list.map((fault) => `  ${fault}`).join('\n'));
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
