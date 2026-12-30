import { createBook } from './book.js';
import { pickOrdinaryJourney } from './journeys.js';
import { readOptions } from './options.js';
import { createRandom } from './random.js';

// Plain comparison, because sorting by language rules can differ between machines.
function sortBy(records, timeField, idField) {
  const key = (record) => record[timeField] + record[idField];
  return records.sort((a, b) => (key(a) < key(b) ? -1 : 1));
}

export function generate(givenOptions) {
  const options = readOptions(givenOptions);
  const random = createRandom(`data ${options.seed}`);
  const book = createBook(random);
  const world = { book, random, options };

  let paymentsLeft = options.payments;
  while (paymentsLeft > 0) {
    const journey = pickOrdinaryJourney(random, paymentsLeft);
    journey.make(world);
    paymentsLeft -= journey.payments;
  }

  const { orders, messages, bankLines } = book.records;
  return {
    data: {
      run: { label: `seed ${options.seed}, ${options.payments} payments`, asOf: options.asOf },
      orders: sortBy(orders, 'createdAt', 'orderId'),
      messages: sortBy(messages, 'occurredAt', 'eventId'),
      bankLines: sortBy(bankLines, 'postedAt', 'lineId'),
    },
  };
}
