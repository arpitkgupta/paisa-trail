import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { writeFiles } from '../src/files.js';
import { generate } from '../src/generate.js';
import { CLEAN, OptionsError } from '../src/options.js';

const MESSAGE_TYPES = [
  'payment.created', 'payment.paid', 'payment.failed', 'refund.created', 'refund.processed', 'refund.failed',
];

async function filesOf(t, options) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'paisa-trail-sim-'));
  t.after(() => fs.rm(folder, { recursive: true }));
  await writeFiles(folder, generate(options));
  const names = (await fs.readdir(folder)).sort();
  const texts = await Promise.all(names.map((name) => fs.readFile(path.join(folder, name), 'utf8')));
  return names.map((name, i) => `${name}\n${texts[i]}`).join('\n');
}

test('two runs with one seed write identical files, and another seed does not', async (t) => {
  const first = await filesOf(t, { seed: 7, payments: 300 });

  assert.equal(await filesOf(t, { seed: 7, payments: 300 }), first);
  assert.notEqual(await filesOf(t, { seed: 8, payments: 300 }), first);
});

// Fails on a machine that makes other data from the same seed. It also fails when we change the generator on purpose:
// then put the new value here.
test('seed 42 gives the same bytes on every machine', async (t) => {
  const hash = createHash('sha256').update(await filesOf(t, {})).digest('hex');

  assert.equal(hash, '01274c2c7706cf965faea54d850e6ced78b44929e8d9341aec427890c853457b');
});

test('makes exactly the number of payments asked for', () => {
  for (const payments of [1, 2, 99, 1000]) {
    const { messages } = generate({ payments }).data;
    assert.equal(new Set(messages.map((message) => message.payment.paymentId)).size, payments);
  }
});

test('ids, references, amounts, times and fields have the agreed shape', () => {
  const { run, orders, messages, bankLines } = generate({ payments: 2000 }).data;
  const id = (prefix) => new RegExp(`^${prefix}_[A-Za-z0-9]{6,32}$`);
  const isMoney = (paise) => Number.isInteger(paise) && paise >= 1 && paise <= 1_000_000_000;
  const isReference = (text) => text === null || /^\d{12}$/.test(text);
  const isTime = (text) => new Date(text).toISOString() === text && text <= run.asOf;
  const hasFields = (record, names) => assert.deepEqual(Object.keys(record).sort(), [...names].sort());

  for (const order of orders) {
    hasFields(order, ['orderId', 'amountPaise', 'status', 'createdAt', 'updatedAt']);
    assert.match(order.orderId, id('ord'));
    assert.ok(isMoney(order.amountPaise));
    assert.ok(['pending', 'paid', 'failed'].includes(order.status));
    assert.ok(isTime(order.createdAt) && isTime(order.updatedAt) && order.createdAt <= order.updatedAt);
  }
  for (const message of messages) {
    hasFields(message, ['eventId', 'type', 'occurredAt', 'payment', 'refund']);
    assert.match(message.eventId, id('evt'));
    assert.ok(MESSAGE_TYPES.includes(message.type));
    assert.ok(isTime(message.occurredAt));
    hasFields(message.payment, ['paymentId', 'orderId', 'amountPaise', 'method', 'bankReference']);
    assert.match(message.payment.paymentId, id('pay'));
    assert.ok(isMoney(message.payment.amountPaise));
    assert.ok(['upi', 'card', 'netbanking'].includes(message.payment.method));
    assert.ok(isReference(message.payment.bankReference));
    assert.equal(message.refund !== null, message.type.startsWith('refund.'));
    if (message.refund) {
      hasFields(message.refund, ['refundId', 'amountPaise', 'bankReference']);
      assert.match(message.refund.refundId, id('rfd'));
      assert.ok(isMoney(message.refund.amountPaise) && isReference(message.refund.bankReference));
    }
  }
  for (const line of bankLines) {
    hasFields(line, ['lineId', 'direction', 'amountPaise', 'bankReference', 'postedAt']);
    assert.match(line.lineId, id('line'));
    assert.ok(['debit', 'credit'].includes(line.direction));
    assert.ok(isMoney(line.amountPaise) && isReference(line.bankReference) && isTime(line.postedAt));
  }
  const ids = [...orders.map((o) => o.orderId), ...messages.map((m) => m.eventId), ...bankLines.map((l) => l.lineId)];
  assert.equal(new Set(ids).size, ids.length);
});

test('in clean data every paid payment has one paid order and one bank debit that agree with it', () => {
  const { orders, messages, bankLines } = generate({ ...CLEAN, payments: 2000 }).data;
  const orderById = new Map(orders.map((order) => [order.orderId, order]));
  const debits = bankLines.filter((line) => line.direction === 'debit');
  const paid = messages.filter((message) => message.type === 'payment.paid');

  for (const { payment } of paid) {
    const order = orderById.get(payment.orderId);
    assert.equal(order.status, 'paid');
    assert.equal(order.amountPaise, payment.amountPaise);
    const own = debits.filter((line) => line.bankReference === payment.bankReference);
    assert.deepEqual(own.map((line) => line.amountPaise), [payment.amountPaise]);
  }
  assert.equal(debits.length, paid.length);
  const paidOrders = orders.filter((order) => order.status === 'paid');
  assert.equal(paidOrders.length, paid.length, 'every paid order has exactly one paid payment');
});

test('clean data has failures where no money moved, and refunds that reached the bank on time', () => {
  const { messages, bankLines } = generate({ ...CLEAN, payments: 2000, refundDueDays: 5 }).data;
  const failed = messages.filter((message) => message.type === 'payment.failed');
  assert.ok(failed.length > 100);
  assert.ok(failed.every((message) => message.payment.bankReference === null));

  const created = messages.filter((message) => message.type === 'refund.created');
  const credits = bankLines.filter((line) => line.direction === 'credit');
  assert.ok(created.length > 20);
  assert.equal(credits.length, created.length);
  for (const { refund, occurredAt } of created) {
    const processed = messages.find((m) => m.type === 'refund.processed' && m.refund.refundId === refund.refundId);
    const credit = credits.find((line) => line.bankReference === processed.refund.bankReference);
    assert.equal(credit.amountPaise, refund.amountPaise);
    const days = (Date.parse(credit.postedAt) - Date.parse(occurredAt)) / 86_400_000;
    assert.ok(days > 0 && days <= 5);
    assert.ok(processed.occurredAt < credit.postedAt);
  }
});

test('options that make no sense are refused with their name', () => {
  assert.throws(() => generate({ payments: 0 }), OptionsError);
  assert.throws(() => generate({ seed: 1.5 }), /seed must be/);
  assert.throws(() => generate({ asOf: '2026-12-30' }), /asOf must be/);
  assert.throws(() => generate({ refundDueDays: 99 }), /refundDueDays must be/);
});
