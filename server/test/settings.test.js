import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSettings } from '../src/settings.js';

const complete = {
  PORT: '5281',
  WEBHOOK_SECRET: 'an-example-secret-for-tests-only-123',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_USER: 'paisa_trail',
  DB_PASSWORD: 'not-a-real-password',
  DB_NAME: 'paisa_trail',
};

test('complete settings are read, with ports as numbers', () => {
  const settings = readSettings(complete);
  assert.equal(settings.port, 5281);
  assert.equal(settings.db.port, 3306);
  assert.equal(settings.db.password, 'not-a-real-password');
});

for (const name of Object.keys(complete)) {
  test(`a missing or empty ${name} is named in the message`, () => {
    for (const value of [undefined, '', '  ']) {
      assert.throws(() => readSettings({ ...complete, [name]: value }), {
        message: new RegExp(`- ${name} is missing`),
      });
    }
  });
}

test('the database key is optional', () => {
  assert.equal(readSettings(complete).db.serverPublicKey, undefined);
  assert.equal(readSettings({ ...complete, DB_SERVER_PUBLIC_KEY: ' a key ' }).db.serverPublicKey, 'a key');
});

test('a short WEBHOOK_SECRET is refused without showing it', () => {
  assert.throws(() => readSettings({ ...complete, WEBHOOK_SECRET: 'too-short' }), {
    message: /WEBHOOK_SECRET must have at least 32 characters\nSet them/,
  });
});

test('every problem is listed at once, without showing the password', () => {
  assert.throws(
    () => readSettings({ ...complete, DB_HOST: '', PORT: '30x' }),
    (error) => {
      assert.match(error.message, /DB_HOST is missing/);
      assert.match(error.message, /PORT must be a port number/);
      assert.doesNotMatch(error.message, /not-a-real-password/);
      return true;
    },
  );
});
