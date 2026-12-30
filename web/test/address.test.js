import assert from 'node:assert/strict';
import test from 'node:test';
import { paymentAddress, paymentsAddress, readAddress, summaryAddress } from '../src/lib/address.js';

const runId = 'run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e';
const noFilters = { status: '', problem: '', q: '' };

const open = (address) => {
  const url = new URL(address, 'http://localhost');
  return readAddress(url.pathname, url.search);
};

test('each address opens its page, with or without a slash at the end', () => {
  assert.deepEqual(open('/'), { page: 'home' });
  assert.deepEqual(open(`/demo/${runId}`), { page: 'demo', runId });
  assert.deepEqual(open(`/runs/${runId}`), { page: 'summary', runId });
  assert.deepEqual(open(`/runs/${runId}/`), { page: 'summary', runId });
  assert.deepEqual(open(`/runs/${runId}/payments`), { page: 'payments', runId, filters: noFilters });
  assert.deepEqual(open(`/runs/${runId}/unmatched`), { page: 'unmatched', runId });
  assert.deepEqual(open(`/runs/${runId}/payments/pay_9sXb3Rk1`), { page: 'payment', runId, paymentId: 'pay_9sXb3Rk1' });
});

test('anything else is an unknown page', () => {
  for (const address of ['/demo', `/demo/${runId}/x`, '/runs', '/runs/', '/run/x', `/runs/${runId}/refunds`, `/runs/${runId}/payments/x/y`, '/%E0%A4%A']) {
    assert.deepEqual(open(address), { page: 'unknown' }, address);
  }
});

test('a copied link opens the same filters', () => {
  const filters = { status: 'failed', problem: 'DOUBLE_DEBIT', q: 'pay_9sXb3Rk1' };
  const link = paymentsAddress(runId, filters);
  assert.equal(link, `/runs/${runId}/payments?status=failed&problem=DOUBLE_DEBIT&q=pay_9sXb3Rk1`);
  assert.deepEqual(open(link), { page: 'payments', runId, filters });
});

test('empty filters are left out of the address', () => {
  assert.equal(paymentsAddress(runId, noFilters), `/runs/${runId}/payments`);
  assert.equal(paymentsAddress(runId), `/runs/${runId}/payments`);
  assert.equal(paymentsAddress(runId, { ...noFilters, q: 'a&b=c' }), `/runs/${runId}/payments?q=a%26b%3Dc`);
});

test('spaces around a pasted id are dropped, a wrong value is kept for the API to explain', () => {
  const { filters } = open(`/runs/${runId}/payments?q=%20pay_9sXb3Rk1%20&status=banana&other=1`);
  assert.deepEqual(filters, { status: 'banana', problem: '', q: 'pay_9sXb3Rk1' });
});

test('a strange run id cannot change the address it is put into', () => {
  assert.equal(summaryAddress('a/b?c'), '/runs/a%2Fb%3Fc');
  assert.deepEqual(open('/runs/a%2Fb%3Fc'), { page: 'summary', runId: 'a/b?c' });
  assert.equal(paymentAddress(runId, '../x'), `/runs/${runId}/payments/..%2Fx`);
});
