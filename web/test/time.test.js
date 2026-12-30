import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTime } from '../src/lib/time.js';

test('UTC times are shown in Indian time', () => {
  assert.equal(formatTime('2026-12-30T17:05:00.000Z'), '30 Dec 2026, 10:35 pm IST');
});

test('a late evening in UTC is already the next day in India', () => {
  assert.equal(formatTime('2026-12-31T18:30:00.000Z'), '1 Jan 2027, 12:00 am IST');
  assert.equal(formatTime('2026-12-31T18:29:59.999Z'), '31 Dec 2026, 11:59 pm IST');
});

test('noon is 12 pm, and times without milliseconds work', () => {
  assert.equal(formatTime('2026-09-05T06:30:00Z'), '5 Sep 2026, 12:00 pm IST');
});
