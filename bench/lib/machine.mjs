// Where the numbers were measured. A number without this means nothing on another computer.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

// The settings that decide how much work MySQL does before it says "saved", and how much it keeps in memory.
const MYSQL_SETTINGS = [
  'innodb_flush_log_at_trx_commit', 'sync_binlog', 'log_bin', 'innodb_flush_method', 'innodb_doublewrite',
  'innodb_redo_log_capacity', 'innodb_buffer_pool_size',
];

export async function describeMachine(pool) {
  const [rows] = await pool.query('SHOW GLOBAL VARIABLES WHERE Variable_name IN (?)', [[...MYSQL_SETTINGS, 'version', 'datadir']]);
  const mysql = Object.fromEntries(rows.map((row) => [row.Variable_name, row.Value]));
  const cpus = os.cpus();
  return [
    `Measured: ${new Date().toISOString()}, commit ${commit()}`,
    `CPU: ${cpus[0].model.trim()}, ${cpus.length} threads`,
    `Memory: ${(os.totalmem() / 2 ** 30).toFixed(1)} GB, ${(os.freemem() / 2 ** 30).toFixed(1)} GB free`,
    `Disk with MySQL's data: ${diskOf(mysql.datadir)}`,
    `Power: ${powerState()}`,
    `System: ${os.version()} ${os.release()}. Node ${process.version}. MySQL ${mysql.version}`,
    `MySQL settings: ${MYSQL_SETTINGS.map((name) => `${name}=${mysql[name] ?? 'not there'}`).join(', ')}`,
    `CPU in use before the start, by everything on this computer: ${await cpuInUse()}`,
  ].join('\n');
}

// Other programs make the numbers worse and uneven, so the reader should see how busy the computer was.
export async function cpuInUse() {
  const read = () => os.cpus().reduce(
    (sum, { times }) => ({ idle: sum.idle + times.idle, all: sum.all + times.user + times.nice + times.sys + times.irq + times.idle }),
    { idle: 0, all: 0 },
  );
  const before = read();
  await wait(3000);
  const after = read();
  return `${Math.round(100 * (1 - (after.idle - before.idle) / (after.all - before.all)))}%`;
}

const commit = () => {
  const git = (...args) => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
  return git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain') ? ' with uncommitted changes' : '');
};

// Only Windows is asked. Anywhere else the reader has to add these two by hand.
function powershell(command) {
  if (process.platform !== 'win32') return 'not looked up on this system';
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}

function diskOf(folder) {
  const letter = path.parse(folder).root[0];
  if (!/^[a-z]$/i.test(letter)) return 'unknown';
  return powershell(`$n = (Get-Partition -DriveLetter ${letter}).DiskNumber;
    Get-PhysicalDisk | Where-Object DeviceId -eq $n | ForEach-Object { "$($_.FriendlyName), $($_.BusType) $($_.MediaType)" }`);
}

function powerState() {
  return powershell(`$b = Get-CimInstance Win32_Battery;
    if (-not $b) { 'no battery' } elseif ($b.BatteryStatus -eq 1) { 'on battery' } else { 'plugged in' };
    (powercfg /getactivescheme) -replace '.*\\((.*)\\).*', 'power plan $1'`).replace(/\s*\n\s*/g, ', ');
}
