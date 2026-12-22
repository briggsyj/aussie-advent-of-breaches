import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../src/logic.js');

const TZ = 'Australia/Sydney';
const stateOf = (c, d) => c.doors.find((x) => x.day === d).state;

test('todayDoor uses Sydney time, not UTC', () => {
  // 13:30 UTC on 21 Dec is 00:30 AEDT on 22 Dec
  assert.equal(L.todayDoor(new Date('2026-12-21T13:30:00Z'), TZ, 2026), 22);
  assert.equal(L.todayDoor(new Date('2026-12-21T12:30:00Z'), TZ, 2026), 21);
});

test('todayDoor is 0 before December and 25 after the 24th / after the year', () => {
  assert.equal(L.todayDoor(new Date('2026-11-30T12:00:00Z'), TZ, 2026), 0);
  assert.equal(L.todayDoor(new Date('2026-12-28T12:00:00Z'), TZ, 2026), 25);
  assert.equal(L.todayDoor(new Date('2027-02-01T12:00:00Z'), TZ, 2026), 25);
  assert.equal(L.todayDoor(new Date('2025-12-10T12:00:00Z'), TZ, 2026), 0);
});

test('future doors are never openable, even if their data somehow exists', () => {
  const c = L.computeDoors(10, [1, 2, 3, 12, 20]);
  for (let d = 11; d <= 24; d++) assert.equal(stateOf(c, d), 'future');
  assert.equal(c.latest, 10);
  assert.equal(stateOf(c, 10), 'featured');
});

test("only today's door is featured; earlier ones are open or missing", () => {
  const c = L.computeDoors(5, [1, 2, 5]);
  assert.equal(stateOf(c, 5), 'featured');
  assert.equal(stateOf(c, 2), 'open');
  assert.equal(stateOf(c, 1), 'open');
  assert.equal(stateOf(c, 3), 'missing');
  assert.equal(stateOf(c, 4), 'missing');
  assert.equal(c.doors.filter((d) => d.state === 'featured').length, 1);
});

test("today's door can be peeled before anything is filed for it", () => {
  const c = L.computeDoors(6, [1, 2, 3, 4, 5]);
  assert.equal(stateOf(c, 6), 'featured');
  assert.equal(stateOf(c, 5), 'open');
  assert.equal(stateOf(c, 7), 'future');
});

test('before December nothing is openable; after the 24th the last filed day is featured', () => {
  assert.ok(L.computeDoors(0, [1]).doors.every((d) => d.state === 'future'));
  assert.equal(L.computeDoors(25, [1, 23]).latest, 23);
  assert.equal(L.computeDoors(25, []).latest, 0);
});

test('formatRecords', () => {
  assert.equal(L.formatRecords(null), 'unknown');
  assert.equal(L.formatRecords(999), '999');
  assert.equal(L.formatRecords(1500), '1.5K');
  assert.equal(L.formatRecords(2400000), '2.4M');
  assert.equal(L.formatRecords(1.2e9), '1.2B');
});

test('rarity follows severity', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(L.rarityOf), [0, 0, 1, 2, 3]);
});

test('a pack holds only the cards not pulled yet, least rare first', () => {
  const list = [{ org: 'Big', spice: 5, records: 9 }, { org: 'Small Co.', spice: 1, records: null }, { org: 'Mid', spice: 3, records: 2 }];
  assert.deepEqual(L.unpulled(list, []).map((b) => b.org), ['Small Co.', 'Mid', 'Big']);
  assert.deepEqual(L.unpulled(list, [L.cardKey('small co')]).map((b) => b.org), ['Mid', 'Big']);
  assert.deepEqual(L.unpulled(list, ['big', 'smallco', 'mid']), []);
  assert.equal(L.unpulled([...list, { org: 'constructor', spice: 1 }], []).length, 4);
});

test('brandHues picks the company colours and ignores white, black and transparent', () => {
  const px = (r, g, b, a = 255, n = 1) => Array(n).fill([r, g, b, a]).flat();
  const logo = [...px(255, 255, 255, 255, 50), ...px(10, 10, 10, 255, 20), ...px(230, 0, 0, 255, 10), ...px(0, 60, 220, 255, 4), ...px(0, 255, 0, 0, 40)];
  const [first, second] = L.brandHues(logo);
  assert.equal(first, 0);
  assert.ok(second > 215 && second < 235, String(second));
  assert.deepEqual(L.brandHues(px(128, 128, 128, 255, 9)), []);
});
