import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebuildState } from '../src/worker/payment-state.js';
import { paymentMessage, refund } from './helpers/examples.js';
import { allOrders } from './helpers/orders.js';

const at = (time) => `2026-12-28T${time}Z`;
const details = (changes) => ({ ...paymentMessage().payment, ...changes });

// Checks the result for every order the messages can come in.
function assertState(messages, expected) {
  for (const order of allOrders(messages)) {
    const { payment, refunds } = rebuildState(order);
    if (expected.payment) assert.partialDeepStrictEqual(payment, expected.payment);
    if (expected.refunds) {
      assert.equal(refunds.length, expected.refunds.length);
      const sorted = refunds.toSorted((a, b) => (a.refundId < b.refundId ? -1 : 1));
      assert.partialDeepStrictEqual(sorted, expected.refunds);
    }
  }
}

test('paid beats failed, and failed beats created, whatever their times say', () => {
  const created = paymentMessage({ eventId: 'evt_aaaaaa', type: 'payment.created', occurredAt: at('12:00:00') });
  const failed = paymentMessage({ eventId: 'evt_bbbbbb', type: 'payment.failed', occurredAt: at('11:00:00') });
  const paid = paymentMessage({ eventId: 'evt_cccccc', type: 'payment.paid', occurredAt: at('10:00:00') });

  assertState([created], { payment: { status: 'created' } });
  assertState([created, failed], { payment: { status: 'failed' } });
  assertState([created, failed, paid], {
    payment: { status: 'paid', startedAt: new Date(at('10:00:00')), updatedAt: new Date(at('12:00:00')) },
  });
});

test('details come from the message that decided the status', () => {
  const paid = paymentMessage({ eventId: 'evt_aaaaaa', payment: details({ amountPaise: 100, method: 'card' }) });
  const failedLater = paymentMessage({
    eventId: 'evt_bbbbbb',
    type: 'payment.failed',
    occurredAt: at('23:00:00'),
    payment: details({ amountPaise: 200, bankReference: null }),
  });
  assertState([paid, failedLater], {
    payment: { status: 'paid', amountPaise: 100, method: 'card', bankReference: '636312345678' },
  });
});

test('between two messages of one type the later one wins, and at equal times the larger event id', () => {
  const paid = (eventId, occurredAt, amountPaise) =>
    paymentMessage({ eventId, occurredAt, payment: details({ amountPaise }) });

  // As text "09:14:31Z" sorts after "09:14:31.500Z", but it's the earlier moment.
  assertState([paid('evt_zzzzzz', at('09:14:31'), 1), paid('evt_aaaaaa', at('09:14:31.500'), 2)], {
    payment: { amountPaise: 2 },
  });
  // Small letters sort after capital letters, as in the database.
  assertState([paid('evt_ZZZZZZ', at('09:14:31'), 1), paid('evt_aaaaaa', at('09:14:31.000'), 2)], {
    payment: { amountPaise: 2 },
  });
});

test('a payment known only from its refunds is "created", with the details of the latest refund message', () => {
  const refundMessage = (eventId, type, time, orderId) =>
    paymentMessage({ eventId, type, occurredAt: at(time), payment: details({ orderId }), refund: refund() });
  const asked = refundMessage('evt_aaaaaa', 'refund.created', '10:00:00', 'ord_early1');
  const sent = refundMessage('evt_bbbbbb', 'refund.processed', '11:00:00', 'ord_later1');

  assertState([asked, sent], { payment: { status: 'created', orderId: 'ord_later1' }, refunds: [{ status: 'processed' }] });

  // Its own message decides as soon as there is one, but the refund's time still counts.
  const created = paymentMessage({ eventId: 'evt_cccccc', type: 'payment.created', occurredAt: at('10:30:00') });
  assertState([asked, sent, created], {
    payment: { orderId: 'ord_7Kd02mQx', startedAt: new Date(at('10:00:00')), updatedAt: new Date(at('11:00:00')) },
  });
});

test('each refund of a payment has its own status, amount and times', () => {
  const message = (eventId, type, time, refundId, amountPaise) =>
    paymentMessage({ eventId, type, occurredAt: at(time), refund: refund({ refundId, amountPaise }) });

  assertState(
    [
      message('evt_aaaaaa', 'refund.created', '10:00:00', 'rfd_aaaaaa', 100),
      message('evt_bbbbbb', 'refund.failed', '12:00:00', 'rfd_aaaaaa', 100),
      message('evt_cccccc', 'refund.processed', '11:00:00', 'rfd_aaaaaa', 90),
      message('evt_dddddd', 'refund.failed', '13:00:00', 'rfd_bbbbbb', 200),
    ],
    {
      refunds: [
        {
          refundId: 'rfd_aaaaaa',
          status: 'processed',
          amountPaise: 90,
          createdAt: new Date(at('10:00:00')),
          updatedAt: new Date(at('12:00:00')),
        },
        { refundId: 'rfd_bbbbbb', status: 'failed', amountPaise: 200 },
      ],
    },
  );
});
