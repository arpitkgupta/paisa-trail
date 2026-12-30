// Decides which payment or refund each bank line belongs to, by the rules under "Matching" in docs/api.md.
// Nothing here touches the database.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Returns
//   matches:   [{ line, payment, refund, matchedBy }], where refund is null for a debit
//   unmatched: [{ line, fits: [{ payment, refund }], sameReference }]
export function matchLines({ payments, refunds, lines }) {
  const paymentsById = new Map(payments.map((payment) => [payment.paymentId, payment]));
  // Debits are compared with payments and credits with refunds. From here on both are "records".
  const debits = placeLines(
    lines.filter((line) => line.direction === 'debit'),
    payments.map((payment) => toRecord(payment, payment.startedAt, { payment, refund: null })),
    // Posted from 5 minutes before the payment started until 24 hours after.
    (postedAt) => ({ from: postedAt - 24 * HOUR, to: postedAt + 5 * MINUTE }),
  );
  const credits = placeLines(
    lines.filter((line) => line.direction === 'credit'),
    refunds.map((refund) =>
      toRecord(refund, refund.createdAt, { payment: paymentsById.get(refund.paymentId), refund }),
    ),
    // Posted after the refund was asked for. Times are whole milliseconds, so "before" is "at most one less".
    (postedAt) => ({ from: -Infinity, to: postedAt - 1 }),
  );
  return {
    matches: [...debits.matches, ...credits.matches],
    unmatched: [...debits.unmatched, ...credits.unmatched],
  };
}

const toRecord = ({ amountPaise, bankReference }, time, owner) => ({
  amountPaise,
  bankReference,
  time: time.getTime(),
  owner,
});

// `timesFor(postedAt)` gives the times a record may have to fit a line posted then.
function placeLines(lines, records, timesFor) {
  const byReference = placeByReference(lines, records);
  const byAmount = placeByAmountAndTime(byReference.left, byReference.freeRecords, timesFor);
  return {
    matches: [...byReference.matches, ...byAmount.matches],
    unmatched: [...byReference.unmatched, ...byAmount.unmatched],
  };
}

function placeByReference(lines, records) {
  const recordsByReference = Map.groupBy(records, (record) => record.bankReference);
  const matched = new Set();
  const matches = [];
  const unmatched = [];
  const left = [];
  for (const line of lines) {
    const named = line.bankReference === null ? [] : (recordsByReference.get(line.bankReference) ?? []);
    if (named.length === 0) {
      left.push(line);
    } else if (named.length === 1) {
      matches.push({ line, ...named[0].owner, matchedBy: 'reference' });
      matched.add(named[0]);
    } else {
      unmatched.push({ line, fits: named.map((record) => record.owner), sameReference: true });
    }
  }
  return { matches, unmatched, left, freeRecords: records.filter((record) => !matched.has(record)) };
}

function placeByAmountAndTime(lines, records, timesFor) {
  const findFits = makeFitFinder(records, timesFor);
  const candidates = lines.map((line) => ({ line, fits: findFits(line) }));
  const linesPerRecord = new Map();
  for (const record of candidates.flatMap(({ fits }) => fits)) {
    linesPerRecord.set(record, (linesPerRecord.get(record) ?? 0) + 1);
  }

  const matches = [];
  const unmatched = [];
  for (const { line, fits } of candidates) {
    // Each must be the other's only choice. Anything less would be a guess.
    if (fits.length === 1 && linesPerRecord.get(fits[0]) === 1) {
      matches.push({ line, ...fits[0].owner, matchedBy: 'amount_and_time' });
    } else {
      unmatched.push({ line, fits: fits.map((record) => record.owner), sameReference: false });
    }
  }
  return { matches, unmatched };
}

// Sorted by time within each amount, so a line only looks at records it can really fit, not at every record.
function makeFitFinder(records, timesFor) {
  const sorted = records.toSorted((a, b) => a.time - b.time);
  const all = Map.groupBy(sorted, (record) => record.amountPaise);
  const withoutReference = Map.groupBy(
    sorted.filter((record) => record.bankReference === null),
    (record) => record.amountPaise,
  );
  return (line) => {
    // When both have a reference and it isn't the same one, they are different payments.
    const sameAmount = (line.bankReference === null ? all : withoutReference).get(line.amountPaise) ?? [];
    const { from, to } = timesFor(line.postedAt.getTime());
    return sameAmount.slice(countBefore(sameAmount, from), countBefore(sameAmount, to + 1));
  };
}

// How many of the records, sorted by time, are earlier than `time`. Halves the search each step.
function countBefore(records, time) {
  let low = 0;
  let high = records.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (records[middle].time < time) low = middle + 1;
    else high = middle;
  }
  return low;
}
