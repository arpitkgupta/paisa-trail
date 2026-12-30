// Compares what one run left in the database with what was sent. Every fault is one line that starts with its kind and
// names an id, never an amount or a message.
import { expectedBalances, readMessagesIndependently } from './expected.mjs';

// `sent` is the simulator's data, `answers` a map from event id to { accepted, saidNew }: how often the server answered 2xx,
// and how often it said the message was new. `seen` is what readRun found.
export function findFaults({ sent, runId, answers, seen }) {
  const expected = readMessagesIndependently(sent.messages);
  return [
    ...findMessageFaults(sent.messages, runId, answers, seen.messages),
    ...compareRecords('order', sent.orders, seen.orders, (order) => order.orderId),
    ...compareRecords('bank line', sent.bankLines, seen.bankLines, (line) => line.lineId),
    ...compareRecords('payment', expected.payments, seen.payments, (payment) => payment.paymentId),
    ...compareRecords('refund', expected.refunds, seen.refunds, (refund) => `${refund.paymentId} ${refund.refundId}`),
    ...findBrokenMovements(seen.entries),
    ...findWrongMoney(expectedBalances(expected), seen.entries),
  ];
}

function findMessageFaults(messages, runId, answers, rows) {
  const faults = [];
  const rowsOf = Map.groupBy(rows, (row) => row.eventId);
  for (const message of messages) {
    const { eventId } = message;
    const saved = rowsOf.get(eventId) ?? [];
    const { accepted = 0, saidNew = 0 } = answers.get(eventId) ?? {};
    rowsOf.delete(eventId);
    if (accepted === 0) faults.push(`NOT ACCEPTED: message ${eventId} never got a 2xx`);
    if (accepted > 0 && saved.length === 0) faults.push(`LOST: message ${eventId} got a 2xx and isn't saved`);
    if (saved.length > 1) faults.push(`SAVED TWICE: message ${eventId} has ${saved.length} rows`);
    if (saidNew > 1) faults.push(`SAID NEW TWICE: message ${eventId} was called new ${saidNew} times`);
    for (const row of saved) {
      if (row.state !== 'done') faults.push(`NOT HANDLED: message ${eventId} is ${row.state} (${row.lastError ?? 'no error'})`);
      if (row.body.toString() !== JSON.stringify({ ...message, runId })) {
        faults.push(`CHANGED: message ${eventId} isn't saved as it was sent`);
      }
    }
  }
  for (const eventId of rowsOf.keys()) faults.push(`EXTRA: message ${eventId} was never sent`);
  return faults;
}

const plain = (value) => (value instanceof Date ? value.toISOString() : value);

function compareRecords(kind, wanted, rows, idOf) {
  const faults = [];
  const rowOf = new Map(rows.map((row) => [idOf(row), row]));
  for (const record of wanted) {
    const id = idOf(record);
    const row = rowOf.get(id);
    rowOf.delete(id);
    if (!row) {
      faults.push(`MISSING: ${kind} ${id}`);
      continue;
    }
    const wrong = Object.keys(record).filter((field) => plain(row[field]) !== record[field]);
    if (wrong.length > 0) faults.push(`WRONG: ${kind} ${id} has another ${wrong.join(', ')}`);
  }
  for (const id of rowOf.keys()) faults.push(`EXTRA: ${kind} ${id}`);
  return faults;
}

function findBrokenMovements(entries) {
  return [...Map.groupBy(entries, (entry) => entry.movementId)]
    .filter(([, sides]) => sides.length < 2 || sides.reduce((sum, side) => sum + side.amountPaise, 0) !== 0)
    .map(([id]) => `BROKEN MOVEMENT: movement ${id} doesn't have two sides that add up to zero`);
}

function findWrongMoney(wanted, entries) {
  const balances = new Map();
  for (const { paymentId, refundId, account, amountPaise } of entries) {
    const key = `${paymentId} ${refundId} ${account}`;
    balances.set(key, (balances.get(key) ?? 0) + amountPaise);
  }
  const faults = [];
  for (const key of new Set([...wanted.keys(), ...balances.keys()])) {
    const [should, is] = [wanted.get(key) ?? 0, balances.get(key) ?? 0];
    if (is === should) continue;
    const isMore = Math.abs(is) > Math.abs(should) && is * should >= 0;
    faults.push(`${isMore ? 'COUNTED TOO MUCH' : 'WRONG MONEY'}: ${key.replace(/ +/g, ' ')}`);
  }
  return faults;
}

// The parts of two runs of the same data that must be equal, whatever happened on the way.
export function compareRuns(calm, crashed) {
  const faults = [];
  for (const part of ['orders', 'payments', 'refunds', 'bankLines', 'lineMatches', 'problems']) {
    if (JSON.stringify(calm[part]) !== JSON.stringify(crashed[part])) faults.push(`DIFFERENT: ${part} aren't the same as without crashes`);
  }
  if (JSON.stringify(accountTotals(calm.entries)) !== JSON.stringify(accountTotals(crashed.entries))) {
    faults.push("DIFFERENT: the account totals aren't the same as without crashes");
  }
  return faults;
}

export function accountTotals(entries) {
  const totals = { customer: 0, payment_company: 0, on_the_way_back: 0 };
  for (const { account, amountPaise } of entries) if (account) totals[account] += amountPaise;
  return totals;
}
