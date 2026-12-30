// Runs the simulator as a separate program, so its answers never share memory with the matching.
// All that comes back is two lines of JSON: { planted } and { score }.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';

const PROGRAM = path.resolve(import.meta.dirname, '..', '..', '..', 'sim', 'src', 'cli.js');

// Two simulators and the server share half a gigabyte on the free hosting. Measured: 90 MB each with these, 140 without.
const MEMORY_LIMITS = ['--max-old-space-size=64', '--max-semi-space-size=2'];

// Two short lines are expected. Far more means something is wrong, and it could go on for ever.
const MAX_OUTPUT_BYTES = 64 * 1024;

// Never throws. Returns { score } when everything went well, otherwise { score: null, trouble } for the log.
// It has ended by then, whatever happened: `signal` and the time limit kill it.
export async function runSimulator({ runId, url, seed, secret, timeLimitMs, signal, onPlanted, program = PROGRAM }) {
  const args = [...MEMORY_LIMITS, program, 'demo', '--run', runId, '--url', url, '--seed', String(seed)];
  const child = spawn(process.execPath, args, {
    // Not our whole environment: it has no use for the database password.
    env: { WEBHOOK_SECRET: secret },
    // The channel ('ipc') tells the simulator when this server is gone.
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
    timeout: timeLimitMs,
    signal,
    killSignal: 'SIGKILL',
  });

  let trouble = null;
  let planted = null;
  let score = null;
  let errorText = '';
  let bytes = 0;

  function giveUp(reason) {
    trouble ??= reason;
    child.kill('SIGKILL');
  }
  function count(chunk) {
    bytes += chunk.length;
    if (bytes > MAX_OUTPUT_BYTES) giveUp('it printed too much');
  }
  function readLine(line) {
    if (trouble) return;
    const message = parse(line);
    if (planted === null && isCount(message?.planted)) {
      planted = message.planted;
      onPlanted(planted);
    } else if (planted !== null && score === null && isScore(message?.score)) {
      const { found, missed, falseAlarms } = message.score;
      score = { found, missed, falseAlarms };
    } else {
      giveUp('it printed something unexpected');
    }
  }

  child.stdout.on('data', count);
  child.stderr.on('data', (chunk) => {
    count(chunk);
    if (bytes <= MAX_OUTPUT_BYTES) errorText += chunk;
  });
  createInterface({ input: child.stdout }).on('line', readLine);

  const { exitCode, killedBy } = await new Promise((resolve) => {
    child.on('error', (error) => {
      trouble ??= signal?.aborted ? 'the server is stopping' : `it could not be started or stopped (${error.code})`;
      // With no process there will be no 'close' either.
      if (child.pid === undefined) resolve({});
    });
    child.on('close', (code, killSignal) => resolve({ exitCode: code, killedBy: killSignal }));
  });

  if (!trouble && exitCode !== 0) trouble = `it ended with ${killedBy ?? `code ${exitCode}`}`;
  if (!trouble && score === null) trouble = 'it ended without a score';
  return trouble ? { score: null, trouble: [trouble, ...safeLines(errorText)].join('\n') } : { score };
}

function parse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

const isCount = (value) => Number.isInteger(value) && value >= 0 && value <= 100_000;
const isScore = (score) => [score?.found, score?.missed, score?.falseAlarms].every(isCount);

// Only its own short messages and the lines of code it passed through. Anything else could quote a payment.
const safeLines = (text) => text.split('\n').filter((line) => /^(Sending stopped: |\s+at )/.test(line)).slice(0, 10);
