import { createBook } from './book.js';
import { pickOrdinaryJourney } from './journeys.js';
import { LOOK_ALIKES } from './look-alikes.js';
import { CODES, OptionsError, readOptions } from './options.js';
import { PROBLEMS } from './problems.js';
import { createRandom } from './random.js';

// The same number of each kind, one after the other. Rounded, so every machine gets the same count.
function takeInTurn(kinds, rate, payments) {
  return Array.from({ length: Math.round(rate * payments) }, (_, i) => kinds[i % kinds.length]);
}

function planJourneys(options) {
  const planned = [
    ...CODES.flatMap((code) =>
      takeInTurn(PROBLEMS[code], options.rates[code], options.payments).map((journey) => ({ code, journey }))),
    ...takeInTurn(LOOK_ALIKES, options.lookAlikeRate, options.payments).map((journey) => ({ code: null, journey })),
  ];
  const paymentsUsed = planned.reduce((sum, { journey }) => sum + journey.payments, 0);
  if (paymentsUsed > options.payments) {
    throw new OptionsError(`the rates need ${paymentsUsed} payments, but there are only ${options.payments}`);
  }
  return { planned, paymentsLeft: options.payments - paymentsUsed };
}

const toAnswer = (code, { amountPaise, orders = [], payments = [], refunds = [], lines = [] }) => ({
  code,
  amountPaise,
  orderIds: orders.map((order) => order.orderId),
  paymentIds: payments.map((payment) => payment.paymentId),
  refundIds: refunds.map((refund) => refund.refundId),
  lineIds: lines.map((line) => line.lineId),
});

// Plain comparison, because sorting by language rules can differ between machines. Sorting by time also hides the order
// we made things in, so nothing in the data gives the answers away.
function sortBy(records, timeField, idField) {
  const key = (record) => record[timeField] + record[idField];
  return records.sort((a, b) => (key(a) < key(b) ? -1 : 1));
}

function collectAnswers(problems, options) {
  const { seed, payments, asOf, refundDueDays, rates, lookAlikeRate } = options;
  const count = (code) => problems.filter((problem) => problem.code === code).length;
  return {
    options: { seed, payments, asOf, refundDueDays, rates, lookAlikeRate },
    counts: Object.fromEntries(CODES.map((code) => [code, count(code)])),
    problems,
  };
}

export function generate(givenOptions) {
  const options = readOptions(givenOptions);
  const random = createRandom(`data ${options.seed}`);
  const book = createBook(random);
  const world = { book, random, options };

  const problems = [];
  const plan = planJourneys(options);
  for (const { code, journey } of plan.planned) {
    const outcome = journey.make(world);
    if (code) problems.push(toAnswer(code, outcome));
  }

  let { paymentsLeft } = plan;
  while (paymentsLeft > 0) {
    const journey = pickOrdinaryJourney(random, paymentsLeft);
    journey.make(world);
    paymentsLeft -= journey.payments;
  }

  const { orders, messages, bankLines } = book.records;
  return {
    data: {
      run: { label: `seed ${options.seed}, ${options.payments} payments`, asOf: options.asOf, refundDueDays: options.refundDueDays },
      orders: sortBy(orders, 'createdAt', 'orderId'),
      messages: sortBy(messages, 'occurredAt', 'eventId'),
      bankLines: sortBy(bankLines, 'postedAt', 'lineId'),
    },
    answers: collectAnswers(problems, options),
  };
}
