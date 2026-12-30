// Starts the server's programs as separate processes, and can end them the hard way.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { benchDb } from './database.mjs';

const START_LIMIT_MS = 30_000;
const LOG_KEPT = 20_000;

export const SERVER_FOLDER = path.resolve(import.meta.dirname, '..', '..', 'server');

const running = new Set();
// However this script ends, it leaves nothing behind.
process.on('exit', () => running.forEach((child) => child.kill('SIGKILL')));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

export const childEnv = ({ port, secret }) => ({
  ...process.env,
  PORT: String(port),
  WEBHOOK_SECRET: secret,
  DB_HOST: benchDb.host,
  DB_PORT: String(benchDb.port),
  DB_USER: benchDb.user,
  DB_PASSWORD: benchDb.password,
  DB_NAME: benchDb.database,
});

export function startProcess(script, { args = [], ...settings }) {
  const child = spawn(process.execPath, [script, ...args], { env: childEnv(settings), windowsHide: true });
  running.add(child);
  let log = '';
  const keep = (chunk) => {
    log = (log + chunk).slice(-LOG_KEPT);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const exited = once(child, 'exit').then(() => running.delete(child));
  return {
    get log() {
      return log;
    },
    get hasEnded() {
      return child.exitCode !== null || child.signalCode !== null;
    },
    // SIGKILL can't be caught, so the program gets no chance to finish anything. On Windows it's TerminateProcess.
    async kill() {
      if (this.hasEnded) throw new Error(`The program ended before it was killed:\n${log}`);
      child.kill('SIGKILL');
      await exited;
    },
  };
}

// Something else on our port would answer the health check, and we'd measure or test the wrong program.
export async function checkPortIsFree(port) {
  const socket = net.connect({ port, host: '127.0.0.1' });
  const isTaken = await new Promise((resolve) => {
    socket.once('connect', () => resolve(true));
    socket.once('error', () => resolve(false));
  });
  socket.destroy();
  if (isTaken) throw new Error(`Port ${port} is already used by another program. Choose one with --port.`);
}

export async function waitUntilHealthy(url, program) {
  const giveUpAt = performance.now() + START_LIMIT_MS;
  while (performance.now() < giveUpAt) {
    if (program.hasEnded) throw new Error(`The server stopped while starting:\n${program.log}`);
    const answer = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2000) }).catch(() => null);
    await answer?.arrayBuffer().catch(() => null);
    if (answer?.ok) return;
    await wait(20);
  }
  throw new Error(`The server wasn't ready after ${START_LIMIT_MS / 1000} seconds:\n${program.log}`);
}
