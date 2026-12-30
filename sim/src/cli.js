#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { writeFiles } from './files.js';
import { generate } from './generate.js';
import { CLEAN, CODES, DEFAULTS, OptionsError } from './options.js';

const HELP = `Usage: node sim/src/cli.js write [options]

  write   make the simulated records and write them to a folder

What to make
  --seed <number>             the same seed gives the same data (${DEFAULTS.seed})
  --payments <number>         how many payments (${DEFAULTS.payments})
  --as-of <time>              the moment the records are judged at (${DEFAULTS.asOf})
  --refund-due-days <number>  days a refund may take, a placeholder (${DEFAULTS.refundDueDays})
  --rate <CODE>=<share>       how many of one problem, as a share of the payments; can be repeated
  --look-alikes <share>       how many harmless look-alikes (${DEFAULTS.lookAlikeRate})
  --clean                     no problems or look-alikes, except those you give a rate
  --out <folder>              where the files go (sim/dist/seed-<seed>)

Problem codes and their normal rates
${CODES.map((code) => `  ${code.padEnd(26)}${DEFAULTS.rates[code]}`).join('\n')}`;

const FLAGS = {
  seed: { type: 'string' },
  payments: { type: 'string' },
  'as-of': { type: 'string' },
  'refund-due-days': { type: 'string' },
  rate: { type: 'string', multiple: true },
  'look-alikes': { type: 'string' },
  clean: { type: 'boolean' },
  out: { type: 'string' },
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

async function write(flags) {
  const options = dataOptions(flags);
  const simulation = generate(options);
  const folder = path.resolve(
    flags.out ?? path.join(import.meta.dirname, '..', 'dist', `seed-${options.seed ?? DEFAULTS.seed}`),
  );
  await writeFiles(folder, simulation);
  const { orders, messages, bankLines } = simulation.data;
  console.log(`Simulated ${orders.length} orders, ${messages.length} messages and ${bankLines.length} bank lines. Planted problems:`);
  for (const [code, count] of Object.entries(simulation.answers.counts)) console.log(`  ${code.padEnd(24)}${count}`);
  console.log(`Files: ${folder}`);
}

const COMMANDS = { write };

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
  const isUserMistake = error instanceof OptionsError || error.code?.startsWith('ERR_PARSE_ARGS');
  if (!isUserMistake) throw error;
  console.error(`${error.message}\nSee: node sim/src/cli.js --help`);
  process.exitCode = 1;
}
