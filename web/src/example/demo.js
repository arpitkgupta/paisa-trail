// Example demo runs that move forward in time. A run started with the button has its start in its id, so it goes on
// after a reload. The others stay at one moment, to look at that moment for as long as needed.
import { empty, normal, notRun } from './summaries.js';

const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;
const PLANTED = 65;
const MESSAGES = 2310;
const PLANTED_AT = 2;
const SENT_AT = 11;
const HANDLED_AT = 13;
const CHECKED_AT = 16;
const DONE_AT = 18;

const STAYS_AT = {
  run_demoplanting: 1,
  run_demoreceiving: 8,
  run_demochecking: 14,
  run_demoscoring: 17,
  run_demodone: 60,
  run_demomissed: 60,
  run_demofailed: 8,
  run_demolost: 8,
};
const ALL_FOUND = { found: PLANTED, missed: 0, falseAlarms: 0 };
const SOME_MISSED = { found: 62, missed: 3, falseAlarms: 1 };

// The same share of the problems as the counts in the summary, which must add up to those found.
const PROBLEM_COUNTS = [24, 12, 8, 9, 9, 3];

function secondsIn(runId) {
  const startedAt = /^run_live(\d{13})$/.exec(runId)?.[1];
  if (!startedAt) return STAYS_AT[runId] ?? null;
  const age = Date.now() - Number(startedAt);
  return age < DAY ? age / SECOND : null;
}

let looksBeforeLost = 3;

export function exampleDemoRun(runId) {
  const seconds = secondsIn(runId);
  if (seconds === null) return null;
  if (runId === 'run_demolost' && --looksBeforeLost < 0) throw new TypeError('No network');
  const startedAt = Date.now() - seconds * SECOND;
  const isFailed = runId === 'run_demofailed';
  const isDone = seconds >= DONE_AT;
  const doneScore = runId === 'run_demomissed' ? SOME_MISSED : ALL_FOUND;
  return {
    runId,
    state: isFailed ? 'failed' : isDone ? 'done' : 'running',
    startedAt: iso(startedAt),
    finishedAt: isFailed || isDone ? iso(startedAt + Math.min(seconds, DONE_AT) * SECOND) : null,
    removedAt: iso(startedAt + DAY),
    planted: seconds >= PLANTED_AT ? PLANTED : null,
    score: isDone ? doneScore : null,
  };
}

export function exampleDemoSummary(runId) {
  const seconds = secondsIn(runId);
  if (seconds === null) return null;
  const label = 'demo';
  if (seconds < PLANTED_AT) return { ...empty, label };

  const received = Math.floor(MESSAGES * share(seconds, PLANTED_AT, SENT_AT));
  const done = Math.floor(MESSAGES * share(seconds, PLANTED_AT, HANDLED_AT));
  const messages = { waiting: received - done, done, parked: 0 };
  const arrived = share(seconds, PLANTED_AT, HANDLED_AT);
  const payments = paymentsSoFar(arrived);
  if (seconds < SENT_AT) return { ...notRun, label, messages, payments };
  if (seconds < CHECKED_AT) return { ...notRun, label, messages, payments, matching: { state: 'waiting', finishedAt: null } };
  const problems = normal.problems.map((problem, index) => ({ ...problem, count: PROBLEM_COUNTS[index] }));
  if (runId === 'run_demomissed') problems[0].count -= 2; // 62 found and 1 false alarm
  return { ...normal, label, messages, problems };
}

function paymentsSoFar(arrived) {
  const part = ({ count, amountPaise }) => ({ count: Math.floor(count * arrived), amountPaise: Math.floor(amountPaise * arrived) });
  const { byStatus, ...all } = normal.payments;
  return { ...part(all), byStatus: Object.fromEntries(Object.entries(byStatus).map(([status, sum]) => [status, part(sum)])) };
}

const share = (seconds, from, to) => Math.min(1, (seconds - from) / (to - from));
const iso = (time) => new Date(time).toISOString();

// What the button gets, chosen in the page's address: /?start=limit. "sleepy" fails twice before it answers.
let failuresLeft = 2;

export function exampleStart(method) {
  const start = new URLSearchParams(window.location.search).get('start');
  if (start === 'down') return refuse(503, { code: 'DATABASE_DOWN', message: 'The database is not answering.' });
  if (start === 'sleepy' && failuresLeft-- > 0) return new Response('<h1>Bad gateway</h1>', { status: 502 });
  if (method !== 'POST') return Response.json({ status: 'ok', database: 'up' });
  if (start === 'lost') return new Response('<h1>Bad gateway</h1>', { status: 502 });
  if (start === 'limit') {
    const message = 'You have started 5 runs in the last hour, and that is the limit. Try again in 12 minutes.';
    return refuse(429, { code: 'TOO_MANY_RUNS', message }, { 'Retry-After': '720' });
  }
  if (start === 'running') {
    const message = 'Your last run is not finished yet.';
    return refuse(409, { code: 'ALREADY_RUNNING', runId: 'run_demoreceiving', message });
  }
  return Response.json({ runId: `run_live${Date.now()}` }, { status: 201 });
}

function refuse(status, error, headers) {
  return Response.json({ error }, { status, headers });
}
