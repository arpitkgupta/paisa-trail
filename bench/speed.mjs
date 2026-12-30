// The speed test: node bench/speed.mjs [--payments 2000] [--repeats 5] [--in-flight 10] [--workers 0,1,2,4,8]
//
// How many payment messages the API accepts in a second, how long an answer takes, and how many messages are handled in a
// second from the first one received to the last one finished. 0 workers shows the API alone.
//
// Everything runs on one computer: this script, the API and its workers in one Node process, and MySQL. They take CPU
// time from each other and there's no network in between, so the numbers are about this computer and not about a server online.
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { generate } from '../sim/src/generate.js';
import { sign } from '../sim/src/signed-post.js';
import { openBenchDatabase } from './lib/database.mjs';
import { cpuInUse, describeMachine } from './lib/machine.mjs';
import { median, percentile, readWhole, spread } from './lib/numbers.mjs';
import { checkPortIsFree, startProcess, waitUntilHealthy } from './lib/processes.mjs';

const WARM_UP_PAYMENTS = 500;
const HANDLING_LIMIT_MS = 600_000;
// Repeats further apart than this aren't worth quoting as one number.
const CLOSE_ENOUGH = 0.1;

const { values: flags } = parseArgs({
  options: {
    payments: { type: 'string', default: '2000' },
    repeats: { type: 'string', default: '5' },
    'in-flight': { type: 'string', default: '10' },
    workers: { type: 'string', default: '0,1,2,4,8' },
    port: { type: 'string', default: '5288' },
  },
});
const payments = readWhole(flags, 'payments', 10, 100_000);
const repeats = readWhole(flags, 'repeats', 1, 100);
const inFlight = readWhole(flags, 'in-flight', 1, 200);
const port = readWhole(flags, 'port', 1);
const workerCounts = flags.workers.split(',').map((workers) => readWhole({ workers }, 'workers', 0, 64));

const url = `http://localhost:${port}`;
const secret = randomBytes(32).toString('hex');

// Made once, so every round sends the same messages.
const warmUp = generate({ seed: 100, payments: WARM_UP_PAYMENTS }).data;
const measured = generate({ seed: 42, payments }).data;

async function main() {
  await checkPortIsFree(port);
  const database = await openBenchDatabase();
  try {
    const pool = await database.empty();
    console.log(await describeMachine(pool));
    await pool.end();
    console.log(`Each round: an empty database, a new process, ${warmUp.messages.length} messages to warm up, then ${measured.messages.length} measured.`);
    console.log(`Simulated messages, each sent once, ${inFlight} waiting for an answer at any time, as fast as they're answered.\n`);

    const rounds = new Map(workerCounts.map((workers) => [workers, []]));
    for (let repeat = 0; repeat < repeats; repeat += 1) {
      // Another one goes first each time, so a computer that gets slower doesn't always hit the same one.
      const start = repeat % workerCounts.length;
      for (const workers of [...workerCounts.slice(start), ...workerCounts.slice(0, start)]) {
        const round = await measureRound(database, workers);
        rounds.get(workers).push(round);
        console.log(`repeat ${repeat + 1}, ${workers} workers: ${describeRound(round)}`);
      }
    }
    printResults(rounds);
    console.log(`\nCPU in use after the end, by everything on this computer: ${await cpuInUse()}`);
  } finally {
    await database.close();
  }
}

async function measureRound(database, workers) {
  const pool = await database.empty();
  const api = startProcess(path.join(import.meta.dirname, 'lib', 'api-with-workers.mjs'), { args: [String(workers)], port, secret });
  const agent = new http.Agent({ keepAlive: true, maxSockets: inFlight });
  try {
    await waitUntilHealthy(url, api);
    await sendAll(pool, agent, warmUp, workers);
    const { times, seconds, cpuShare, runId } = await sendAll(pool, agent, measured, workers);
    return {
      accepted: times.length / seconds,
      p50: percentile(times, 0.5),
      p95: percentile(times, 0.95),
      p99: percentile(times, 0.99),
      handled: workers > 0 ? await handledPerSecond(pool, runId, times.length) : null,
      cpuShare,
    };
  } finally {
    agent.destroy();
    if (!api.hasEnded) await api.kill();
    await pool.end();
  }
}

// Signed before the clock starts, so our own work isn't part of what's measured. Ends when everything is handled too.
async function sendAll(pool, agent, data, workers) {
  const { runId } = await post(agent, '/feeds/runs', toRequest(data.run));
  const requests = data.messages.map((message) => toRequest({ ...message, runId }));
  const times = [];
  let next = 0;
  const cpuBefore = process.cpuUsage();
  const startedAt = performance.now();

  async function sendNext() {
    while (next < requests.length) {
      const request = requests[next];
      next += 1;
      const sentAt = performance.now();
      const answer = await post(agent, '/webhooks/payments', request);
      times.push(performance.now() - sentAt);
      if (answer.duplicate !== false) throw new Error('A message that was sent once was called a duplicate.');
    }
  }
  await Promise.all(Array.from({ length: inFlight }, sendNext));
  const seconds = (performance.now() - startedAt) / 1000;
  const { user, system } = process.cpuUsage(cpuBefore);
  if (workers > 0) await waitUntilHandled(pool, runId);
  return { runId, times, seconds, cpuShare: (user + system) / 1e6 / seconds };
}

function toRequest(value) {
  const body = Buffer.from(JSON.stringify(value));
  return { body, signature: sign(body, secret) };
}

// Node's plain http client with connections that stay open. It costs less CPU than fetch, which would slow the server.
function post(agent, address, { body, signature }) {
  return new Promise((resolve, reject) => {
    const request = http.request(`${url}${address}`, {
      agent,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'X-Signature': signature },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        if (response.statusCode >= 300) reject(new Error(`${address} answered ${response.statusCode}: ${text}`));
        else resolve(JSON.parse(text));
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}

async function waitUntilHandled(pool, runId) {
  const giveUpAt = performance.now() + HANDLING_LIMIT_MS;
  while (performance.now() < giveUpAt) {
    // Stops at the first row it finds, so asking costs MySQL next to nothing.
    const [waiting] = await pool.query("SELECT 1 FROM messages WHERE state = 'waiting' LIMIT 1");
    if (waiting.length === 0) return;
    await wait(100);
  }
  throw new Error(`Run ${runId} still has waiting messages after ${HANDLING_LIMIT_MS / 1000} seconds`);
}

// From the first message received to the last one finished, both on MySQL's clock.
async function handledPerSecond(pool, runId, expected) {
  const [[{ count, seconds }]] = await pool.query(
    `SELECT COUNT(*) AS count, TIMESTAMPDIFF(MICROSECOND, MIN(received_at), MAX(finished_at)) / 1000000 AS seconds
     FROM messages WHERE run_id = ? AND state = 'done' AND attempts = 1`,
    [runId],
  );
  // A retry waits at least a second, which would be measured as slowness.
  if (count !== expected) console.log(`  ${expected - count} messages needed more than one try or were parked`);
  return expected / Number(seconds);
}

const whole = (number) => String(Math.round(number));
const oneDecimal = (number) => number.toFixed(1);

function describeRound({ accepted, handled, p50, p95, p99, cpuShare }) {
  const handling = handled === null ? '' : `, handled ${whole(handled)}/s`;
  return `accepted ${whole(accepted)}/s${handling}, answers p50 ${oneDecimal(p50)} p95 ${oneDecimal(p95)} p99 ${oneDecimal(p99)} ms, this script used ${whole(cpuShare * 100)}% of one CPU thread`;
}

function printResults(rounds) {
  const cell = (list, name, format) => {
    const numbers = list.map((round) => round[name]);
    if (numbers[0] === null) return '-';
    return `${format(median(numbers))} (${format(Math.min(...numbers))} to ${format(Math.max(...numbers))})`;
  };
  console.log(`\nThe middle one of ${repeats} repeats (lowest to highest):\n`);
  console.log('| Workers | Accepted a second | Answer p50, ms | p95, ms | p99, ms | Handled a second |');
  console.log('|---|---|---|---|---|---|');
  for (const [workers, list] of rounds) {
    const cells = [
      cell(list, 'accepted', whole), cell(list, 'p50', oneDecimal), cell(list, 'p95', oneDecimal), cell(list, 'p99', oneDecimal),
      cell(list, 'handled', whole),
    ];
    console.log(`| ${workers} | ${cells.join(' | ')} |`);
  }
  if (repeats < 3) {
    console.log('\nToo few repeats to say whether they agree.');
    return;
  }
  console.log(`\nHow far the repeats are apart, highest less lowest as a share of the middle one (up to ${CLOSE_ENOUGH * 100}% is close enough to quote):`);
  for (const [workers, list] of rounds) {
    const parts = ['accepted', 'p50', 'p95', 'p99', 'handled'].filter((name) => list[0][name] !== null).map((name) => {
      const share = spread(list.map((round) => round[name]));
      return `${name} ${whole(share * 100)}%${share > CLOSE_ENOUGH ? ' DO NOT QUOTE' : ''}`;
    });
    console.log(`  ${workers} workers: ${parts.join(', ')}`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
