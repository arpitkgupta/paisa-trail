// Can the crash test fail? node bench/prove-crash-test.mjs
//
// Copies the server into a scratch folder, breaks one rule in the copy, and runs the crash test on it. The test must
// name the fault. An unbroken copy must pass. The real server folder is only read.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SERVER_FOLDER } from './lib/processes.mjs';

const CRASH_TEST = path.join(import.meta.dirname, 'crash.mjs');
const SIZE = ['--payments', '300', '--kills', '25', '--seed', '7'];

// Each change replaces text that must be there exactly once, so a change in the server can't make this prove nothing.
const BREAKS = [
  { name: 'an unbroken copy', changes: [], mustSay: [] },
  {
    name: 'answers "received" before the message is saved',
    changes: [
      ['src/intake/messages.js', '    const isNew = await saveMessage(pool, message, req.body);\n    res.json({ received: true, duplicate: !isNew });',
        '    res.json({ received: true, duplicate: false });\n    const isNew = await saveMessage(pool, message, req.body);'],
    ],
    mustSay: ['LOST AT A CRASH'],
  },
  {
    name: 'marks a message done before its payment is saved',
    changes: [
      ['src/worker/worker.js', '      await handle(connection, message);\n      await markDone(connection, message.id);',
        '      await markDone(connection, message.id);\n      await connection.commit();\n      await connection.beginTransaction();\n      await handle(connection, message);'],
    ],
    // Which one shows depends on whether the payment had an earlier message.
    mustSay: ['MISSING', 'WRONG'],
  },
  {
    name: 'handles a message without a transaction',
    changes: [['src/worker/worker.js', '    await connection.beginTransaction();\n', '']],
    mustSay: ['BROKEN MOVEMENT', 'COUNTED TOO MUCH', 'WRONG MONEY'],
  },
  {
    name: 'lets the same message in twice',
    changes: [['migrations/003_create_messages.sql', 'UNIQUE KEY messages_once', 'KEY messages_once']],
    mustSay: ['SAVED TWICE'],
  },
];

const scratch = fs.mkdtempSync(path.join(import.meta.dirname, 'scratch-'));
try {
  for (const [i, { name, changes, mustSay }] of BREAKS.entries()) {
    const folder = path.join(scratch, String(i));
    for (const part of ['src', 'migrations', 'package.json']) {
      fs.cpSync(path.join(SERVER_FOLDER, part), path.join(folder, part), { recursive: true });
    }
    for (const change of changes) breakFile(folder, change);
    const { status, stdout, stderr } = spawnSync(process.execPath, [CRASH_TEST, '--server', folder, ...SIZE], {
      encoding: 'utf8',
      maxBuffer: 100 * 1024 * 1024,
    });
    const result = stdout.split('\n').find((line) => /^(PASSED|FAILED)/.test(line));
    const isRight = mustSay.length === 0
      ? status === 0 && result?.startsWith('PASSED')
      : status === 1 && mustSay.some((kind) => result?.includes(`${kind} `));
    console.log(`${isRight ? 'as expected' : 'NOT AS EXPECTED'}: ${name}\n  exit code ${status}. ${result ?? stderr}`);
    if (!isRight) process.exitCode = 1;
  }
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

function breakFile(folder, [file, before, after]) {
  const target = path.join(folder, file);
  const text = fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n');
  if (text.split(before).length !== 2) throw new Error(`${file} has changed, so this script must be brought up to date.`);
  fs.writeFileSync(target, text.replace(before, () => after));
}
