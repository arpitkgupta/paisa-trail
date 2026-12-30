// The public "Break 1,000 payments" demo: starts a run, looks after its simulator, and removes old runs.
import crypto from 'node:crypto';
import { ApiError, describeForLog } from '../intake/errors.js';
import {
  addDemoRun, alreadyRunning, failUnfinishedRuns, findOldRuns, finishDemoRun, refuse, removeOldRun, savePlanted, TIME_LIMIT_SECONDS,
} from './records.js';
import { runSimulator } from './simulator.js';

// More people than this waiting for an answer would wait too long, so the next one hears "no" straight away.
const MOST_WAITING = 20;

// `simulator` is another program to start instead, for tests.
export function createDemo({ pool, webhookSecret, timeLimitMs = TIME_LIMIT_SECONDS * 1000, simulator }) {
  const stopping = new AbortController();
  // What still needs the database after the visitor got an answer.
  const work = new Set();
  let cleaning = null;
  // Requests wait for each other here, so a crowd holds one database connection instead of all of them.
  // The first one waits until runs left over from the server before are marked `failed`.
  let turn = failUnfinishedRuns(pool).catch(logTrouble('marking the runs left over from before'));
  inBackground(turn.then(clean));
  // Each visitor whose press is waiting, and what will come of it.
  const waiting = new Map();

  // Returns the new run's id, or throws the reason why not.
  async function start(request) {
    if (stopping.signal.aborted) throw new ApiError(503, 'DATABASE_DOWN', 'The server is restarting. Please try again in a minute.');
    // The same visitor again: wait for the first press instead of joining the line.
    const first = waiting.get(request.visitor);
    if (first) throw alreadyRunning(await first);
    if (waiting.size >= MOST_WAITING) refuse('Many people pressed the button at the same moment.', 5);
    const started = startNow(request);
    waiting.set(request.visitor, started);
    inBackground(started.catch(() => {}).finally(() => waiting.delete(request.visitor)));
    return started;
  }

  // `hasLeft` says whether the visitor closed the page while waiting. Then nobody would see the run.
  async function startNow({ visitor, url, hasLeft = () => false }) {
    const runId = `run_${crypto.randomBytes(16).toString('hex')}`;
    const added = turn.then(() => {
      if (hasLeft()) refuse('The page was closed before the run could start.', 1);
      return addDemoRun(pool, { runId, visitor });
    });
    turn = added.catch(() => {});
    // Also after a refusal: when the disk is full, only removing old runs can help.
    turn.then(clean);
    await added;
    inBackground(play(runId, url).catch(logTrouble(runId)));
    return runId;
  }

  async function play(runId, url) {
    // Not saved and not in the label: from the seed anyone could work out the answers.
    const seed = crypto.randomInt(2 ** 31);
    let saved = Promise.resolve();
    const { score, trouble } = await runSimulator({
      runId,
      url,
      seed,
      secret: webhookSecret,
      timeLimitMs,
      signal: stopping.signal,
      program: simulator,
      onPlanted: (planted) => {
        saved = savePlanted(pool, runId, planted).catch(logTrouble(runId));
      },
    });
    if (trouble) console.error(`Demo ${runId}: ${trouble}`);
    await saved;
    await finishDemoRun(pool, runId, score);
  }

  function clean() {
    if (stopping.signal.aborted) return;
    cleaning ??= inBackground(removeOldRuns().catch(logTrouble('removing old runs')).finally(() => (cleaning = null)));
  }

  // One at a time, so the new run's messages don't have to wait long for a lock.
  async function removeOldRuns() {
    for (const runId of await findOldRuns(pool)) {
      if (stopping.signal.aborted) return;
      await removeOldRun(pool, runId);
    }
  }

  function inBackground(promise) {
    work.add(promise);
    promise.finally(() => work.delete(promise));
    return promise;
  }

  // Ends the simulators and marks their runs `failed`. Call it before closing the database.
  async function stop() {
    stopping.abort();
    while (work.size > 0) await Promise.all(work);
  }

  return { start, stop };
}

const logTrouble = (what) => (error) => console.error(`Demo, ${what}: ${describeForLog(error)}`);
