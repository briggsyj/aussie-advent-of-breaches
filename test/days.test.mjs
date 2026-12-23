import test from 'node:test';
import assert from 'node:assert/strict';
import { missingDays, ranges, classifyStatus, isoDay } from '../scripts/lib/days.mjs';

test('missingDays lists days up to today without a file', () => {
  assert.deepEqual(missingDays(5, [1, 2, 4]), [3, 5]);
  assert.deepEqual(missingDays(0, []), []);
  assert.deepEqual(missingDays(26, Array.from({ length: 23 }, (_, i) => i + 1)), [24, 25, 26]);
});

test('ranges compresses runs', () => {
  assert.equal(ranges([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
  assert.equal(ranges([]), '');
  assert.equal(ranges([4]), '4');
});

test('classifyStatus: only 404/410 are "dead"; bot-blocking is not treated as a failure', () => {
  assert.equal(classifyStatus(200), 'ok');
  assert.equal(classifyStatus(301), 'ok');
  assert.equal(classifyStatus(404), 'dead');
  assert.equal(classifyStatus(410), 'dead');
  assert.equal(classifyStatus(403), 'blocked');
  assert.equal(classifyStatus(429), 'blocked');
  assert.equal(classifyStatus(503), 'error');
});

test('isoDay pads, and runs on into the next year', () => {
  assert.equal(isoDay(5, 2026), '2026-12-05');
  assert.equal(isoDay(32, 2026), '2027-01-01');
});
