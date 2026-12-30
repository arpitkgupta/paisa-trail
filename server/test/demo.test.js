import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVisitorHash, networkOf } from '../src/demo/visitor.js';
import { readSettings } from '../src/settings.js';
import { TEST_SECRET } from './helpers/server.js';

const request = (remoteAddress, headers = {}) => ({
  socket: { remoteAddress },
  get: (name) => headers[name.toLowerCase()],
});

test('without the setting, headers change nothing about who a visitor is', () => {
  const visitorOf = createVisitorHash({ secret: TEST_SECRET });
  const honest = visitorOf(request('203.0.113.5'));
  assert.match(honest, /^[0-9a-f]{64}$/);
  assert.equal(visitorOf(request('203.0.113.5', { 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '8.8.8.8' })), honest);
  assert.notEqual(visitorOf(request('203.0.113.6')), honest);
});

test('with the setting, only that header counts, and a broken one falls back to the socket', () => {
  const visitorOf = createVisitorHash({ secret: TEST_SECRET, addressHeader: 'X-Real-IP' });
  const direct = createVisitorHash({ secret: TEST_SECRET });
  const proxy = '10.0.0.1';
  const first = visitorOf(request(proxy, { 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '1.1.1.1' }));
  assert.equal(first, direct(request('203.0.113.5')));
  assert.notEqual(first, visitorOf(request(proxy, { 'x-real-ip': '203.0.113.6' })));
  for (const broken of [undefined, '', 'me', '203.0.113.5, 1.1.1.1']) {
    assert.equal(visitorOf(request(proxy, { 'x-real-ip': broken })), direct(request(proxy)));
  }
});

test('an IPv6 /64 is one visitor, and IPv4 is the same in both spellings', () => {
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0DB8:0001:0002::ffff'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(networkOf('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(networkOf('::1'), '0:0:0:0::/64');
  assert.equal(networkOf('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(networkOf('203.0.113.5'), '203.0.113.5');
});

test('the header is an optional setting, and a wrong name is refused', () => {
  const env = {
    PORT: '1', WEBHOOK_SECRET: TEST_SECRET, DB_HOST: 'h', DB_PORT: '1', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'n',
  };
  assert.equal(readSettings(env).visitorAddressHeader, undefined);
  assert.equal(readSettings({ ...env, VISITOR_ADDRESS_HEADER: ' X-Real-IP ' }).visitorAddressHeader, 'X-Real-IP');
  assert.throws(() => readSettings({ ...env, VISITOR_ADDRESS_HEADER: 'a b' }), /VISITOR_ADDRESS_HEADER must be/);
});
