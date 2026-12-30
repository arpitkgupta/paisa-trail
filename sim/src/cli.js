#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runDemo, stopWithParent } from './demo.js';
import { writeFiles } from './files.js';
import { generate } from './generate.js';
import { CLEAN, CODES, DEFAULTS, OptionsError } from './options.js';
import { DELIVERY_DEFAULTS } from './plan-deliveries.js';
import { readProblems, waitForCheck } from './read-problems.js';
import { score } from './score.js';
import { readSecret, readSecretFromEnvironment } from './secret.js';
import { SENDING_DEFAULTS, sendRun } from './send-run.js';
import { NoAnswerError, RefusedError } from './signed-post.js';

const DEFAULT_URL = 'http://localhost:5281';
const DEV_PAGE_URL = 'http://localhost:5280';
const FAILURES_SHOWN = 10;

const HELP = `Usage: node sim/src/cli.js <write|send|score|demo> [options]

  write   make the simulated records and write them to a folder
  send    the same, then send the three records to a running server as a new run
  score   send one run for each seed, wait for the check, and compare what it found with the answers
  demo    started by the server for its public button: fill a run that exists, and print only JSON lines

What to make
  --seeds <list>              only for score: 1,2,42 or 1-10 (1-5)
  --run <id>                  only for demo: the run to fill
  --seed <number>             the same seed gives the same data (${DEFAULTS.seed})
  --payments <number>         how many payments (${DEFAULTS.payments})
  --as-of <time>              the moment the records are judged at (${DEFAULTS.asOf})
  --refund-due-days <number>  days a refund may take (${DEFAULTS.refundDueDays})
  --rate <CODE>=<share>       how many of one problem, as a share of the payments; can be repeated
  --look-alikes <share>       how many harmless look-alikes (${DEFAULTS.lookAlikeRate})
  --clean                     no problems or look-alikes, except those you give a rate
  --out <folder>              where the files go (sim/dist/seed-<seed>)

How to send
  --url <address>             the server (${DEFAULT_URL})
  --duplicates <share>        messages sent twice (${DELIVERY_DEFAULTS.duplicateRate})
  --delays <share>            messages sent late (${DELIVERY_DEFAULTS.delayRate})
  --max-delay <seconds>       the longest delay (${DELIVERY_DEFAULTS.maxDelaySeconds})
  --shuffle <share>           messages sent in each other's place (${DELIVERY_DEFAULTS.shuffleRate})
  --in-flight <number>        messages waiting for an answer at one time (${SENDING_DEFAULTS.inFlight})
  --max-tries <number>        tries for one message when the server doesn't answer or fails (${SENDING_DEFAULTS.maxTries})
  --time-scale <number>       0.1 makes every wait ten times shorter, 0 removes them (${SENDING_DEFAULTS.timeScale})

Problem codes and their normal rates
${CODES.map((code) => `  ${code.padEnd(26)}${DEFAULTS.rates[code]}`).join('\n')}`;

const FLAGS = {
  seeds: { type: 'string' },
  run: { type: 'string' },
  seed: { type: 'string' },
  payments: { type: 'string' },
  'as-of': { type: 'string' },
  'refund-due-days': { type: 'string' },
  rate: { type: 'string', multiple: true },
  'look-alikes': { type: 'string' },
  clean: { type: 'boolean' },
  out: { type: 'string' },
  url: { type: 'string' },
  duplicates: { type: 'string' },
  delays: { type: 'string' },
  'max-delay': { type: 'string' },
  shuffle: { type: 'string' },
  'in-flight': { type: 'string' },
  'max-tries': { type: 'string' },
  'time-scale': { type: 'string' },
  help: { type: 'boolean', short: 'h' },
};

function toNumber(name, text) {
  const number = text.trim() === '' ? NaN : Number(text);
  if (Number.isNaN(number)) throw new OptionsError(`--${name} must be a number`);
  return number;
}

const readNumber = (flags, name) => (flags[name] === undefined ? undefined : toNumber(name, flags[name]));

// ['DOUBLE_DEBIT=0.02'] becomes { DOUBLE_DEBIT: 0.02 }.
function readRates(texts = []) {
  return Object.fromEntries(texts.map((text) => {
    const [code, share = ''] = text.split('=');
    return [code, toNumber(`rate ${code}`, share)];
  }));
}

// Leaves out what wasn't given, so the defaults apply.
const onlyGiven = (values) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

function dataOptions(flags) {
  const base = flags.clean ? CLEAN : DEFAULTS;
  return {
    ...base,
    ...onlyGiven({
      seed: readNumber(flags, 'seed'),
      payments: readNumber(flags, 'payments'),
      asOf: flags['as-of'],
      refundDueDays: readNumber(flags, 'refund-due-days'),
      lookAlikeRate: readNumber(flags, 'look-alikes'),
    }),
    rates: { ...base.rates, ...readRates(flags.rate) },
  };
}

const sendingOptions = (flags) => onlyGiven({
  inFlight: readNumber(flags, 'in-flight'),
  maxTries: readNumber(flags, 'max-tries'),
  timeScale: readNumber(flags, 'time-scale'),
});

const deliveryOptions = (flags) => onlyGiven({
  duplicateRate: readNumber(flags, 'duplicates'),
  delayRate: readNumber(flags, 'delays'),
  shuffleRate: readNumber(flags, 'shuffle'),
  maxDelaySeconds: readNumber(flags, 'max-delay'),
});

function readUrl(text = DEFAULT_URL) {
  if (!/^https?:\/\//.test(text) || !URL.canParse(text)) throw new OptionsError('--url must start with http:// or https://');
  return text.replace(/\/+$/, '');
}

// While developing, the page has its own port. Everywhere else the server shows it at its own address.
const pageAddress = (url) => (url === DEFAULT_URL ? DEV_PAGE_URL : url);

async function write(flags) {
  const options = dataOptions(flags);
  const simulation = generate(options);
  const folder = path.resolve(
    flags.out ?? path.join(import.meta.dirname, '..', 'dist', `seed-${options.seed}`),
  );
  await writeFiles(folder, simulation);
  const { orders, messages, bankLines } = simulation.data;
  console.log(`Simulated ${orders.length} orders, ${messages.length} messages and ${bankLines.length} bank lines. Planted problems:`);
  for (const [code, count] of Object.entries(simulation.answers.counts)) console.log(`  ${code.padEnd(24)}${count}`);
  console.log(`Files: ${folder}`);
  return { data: simulation.data, seed: options.seed };
}

async function send(flags) {
  // Read first, so a wrong address or a missing secret shows before any file is written.
  const url = readUrl(flags.url);
  const secret = readSecret();
  const sending = { ...sendingOptions(flags), delivery: deliveryOptions(flags) };
  const { data, seed } = await write(flags);
  const result = await sendRun(data, {
    ...sending,
    url,
    secret,
    seed,
    onRunStarted: (runId) => console.log(`Run: ${runId}\nPage: ${pageAddress(url)}/runs/${runId}\nSending...`),
  });
  console.log(`Delivered ${result.delivered} of ${result.planned} messages, planned duplicates included.`);
  console.log(`The server already had ${result.answeredDuplicate}. Tries repeated: ${result.sentAgain}.`);
  if (result.failures.length > 0) reportFailures(result.failures);
}

function reportFailures(failures) {
  process.exitCode = 1;
  console.error(`${failures.length} messages were not delivered:`);
  for (const { eventId, reason } of failures.slice(0, FAILURES_SHOWN)) console.error(`  ${eventId} ${reason}`);
  if (failures.length > FAILURES_SHOWN) console.error(`  and ${failures.length - FAILURES_SHOWN} more`);
}

// '1-3,42' becomes [1, 2, 3, 42].
function readSeeds(text = '1-5') {
  return text.split(',').flatMap((part) => {
    const range = /^(\d{1,9})(?:-(\d{1,9}))?$/.exec(part);
    if (!range) throw new OptionsError('--seeds must be like 1,2,42 or 1-10');
    const [first, last] = [Number(range[1]), Number(range[2] ?? range[1])];
    if (last < first || last - first >= 1000) throw new OptionsError('--seeds must go up, by at most 1000');
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
}

async function scoreSeeds(flags) {
  const url = readUrl(flags.url);
  const secret = readSecret();
  const seeds = readSeeds(flags.seeds);
  const sending = { timeScale: 0, ...sendingOptions(flags), delivery: deliveryOptions(flags) };
  const planted = [];
  const reported = [];
  let payments = 0;
  for (const seed of seeds) {
    const { data, answers } = generate({ ...dataOptions(flags), seed });
    const { runId, failures } = await sendRun(data, { ...sending, url, secret, seed });
    if (failures.length > 0) throw new NoAnswerError(`${failures.length} messages of seed ${seed} were not delivered`);
    const summary = await waitForCheck(url, runId);
    planted.push(...answers.problems);
    reported.push(...(await readProblems(url, runId)));
    payments += summary.payments.count;
    console.log(`Seed ${seed}: ${runId}`);
  }
  printScore(score(planted, reported), `${seeds.length} runs, ${payments} simulated payments`);
}

async function demo(flags) {
  stopWithParent();
  if (!/^run_[A-Za-z0-9]{6,32}$/.test(flags.run ?? '')) throw new OptionsError('--run must be the id of a run');
  await runDemo({
    url: readUrl(flags.url),
    secret: readSecretFromEnvironment(),
    runId: flags.run,
    data: dataOptions(flags),
    sending: { ...sendingOptions(flags), delivery: deliveryOptions(flags) },
    print: (value) => console.log(JSON.stringify(value)),
  });
}

function printScore({ result, mistakes }, title) {
  console.log(`\n${title}\n${'Problem'.padEnd(24)}  Found  Missed  False alarms  Wrong details`);
  for (const [code, { found, missed, falseAlarms, wrongDetails }] of Object.entries(result)) {
    const cells = [String(found).padStart(5), String(missed).padStart(6), String(falseAlarms).padStart(12), String(wrongDetails).padStart(13)];
    console.log(`${code.padEnd(24)}  ${cells.join('  ')}`);
  }
  if (mistakes.length === 0) return;
  process.exitCode = 1;
  console.log(`\n${mistakes.slice(0, FAILURES_SHOWN).join('\n')}`);
  if (mistakes.length > FAILURES_SHOWN) console.log(`and ${mistakes.length - FAILURES_SHOWN} more`);
}

const COMMANDS = { write, send, score: scoreSeeds, demo };

async function main() {
  const { values: flags, positionals } = parseArgs({ options: FLAGS, allowPositionals: true });
  const [name] = positionals;
  if (flags.help) {
    console.log(HELP);
    return;
  }
  if (!Object.hasOwn(COMMANDS, name ?? '') || positionals.length > 1) {
    throw new OptionsError(`Say what to do: ${Object.keys(COMMANDS).join(' or ')}`);
  }
  await COMMANDS[name](flags);
}

try {
  await main();
} catch (error) {
  const isServerTrouble = error instanceof RefusedError || error instanceof NoAnswerError;
  const isUserMistake = error instanceof OptionsError || error.code?.startsWith('ERR_PARSE_ARGS');
  if (!isUserMistake && !isServerTrouble) throw error;
  console.error(isServerTrouble ? `Sending stopped: ${error.message}` : `${error.message}\nSee: node sim/src/cli.js --help`);
  process.exitCode = 1;
}
