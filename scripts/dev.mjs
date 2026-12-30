// Runs the API and the dashboard together. If one stops, the other is stopped too.
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const children = [
  spawn(process.execPath, ['--watch', 'src/index.js'], { cwd: path.join(root, 'server'), stdio: 'inherit' }),
  spawn(process.execPath, [vite], { cwd: path.join(root, 'web'), stdio: 'inherit' }),
];

function stopAll(exitCode) {
  for (const child of children) child.kill();
  process.exit(exitCode);
}

for (const child of children) child.on('exit', (code) => stopAll(code ?? 1));
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
