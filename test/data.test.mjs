import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { validateDay, loadArt, loadDays, loadSite, logic } from '../scripts/lib/data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = { year: 2026 };
const good = { date: '2026-12-05', breaches: [{ org: 'Acme', records: 10, data: 'Emails', via: 'phishing', spice: 3, source: 'https://example.com/a' }] };

test('accepts a well-formed day, including a quiet day and unknown record counts', () => {
  assert.equal(validateDay(good, '2026-12-05.json', site), 5);
  assert.equal(validateDay({ date: '2026-12-06', breaches: [] }, '2026-12-06.json', site), 6);
  const unk = structuredClone(good); unk.breaches[0].records = null;
  assert.equal(validateDay(unk, '2026-12-05.json', site), 5);
});

test('days after Christmas and in later years are accepted', () => {
  assert.equal(validateDay({ date: '2026-12-25', breaches: [] }, '2026-12-25.json', site), 25);
  assert.equal(validateDay({ date: '2027-01-01', breaches: [] }, '2027-01-01.json', site), 32);
});

test('rejects bad dates, filenames and fields', () => {
  const bad = (mut, file = '2026-12-05.json') => {
    const e = structuredClone(good); mut(e);
    assert.throws(() => validateDay(e, file, site));
  };
  bad((e) => { e.date = '2026-11-30'; }, '2026-11-30.json');
  bad((e) => { e.date = '2027-02-30'; }, '2027-02-30.json');
  bad((e) => { e.date = '2025-12-05'; }, '2025-12-05.json');
  bad(() => {}, '2026-12-07.json');
  bad((e) => { e.breaches[0].spice = 6; });
  bad((e) => { e.breaches[0].records = -1; });
  bad((e) => { e.breaches[0].records = '10'; });
  bad((e) => { e.breaches[0].org = ''; });
  bad((e) => { e.breaches[0].source = 'http://example.com'; });
  bad((e) => { e.breaches[0].source = 'javascript:alert(1)'; });
  bad((e) => { e.breaches = 'nope'; });
});

function build(dataDir, now, extra = []) {
  const out = mkdtempSync(join(tmpdir(), 'advent-out-'));
  execFileSync('node', [join(root, 'scripts/build.mjs'), '--data', dataDir, '--now', now, '--out', out, ...extra], { cwd: '/', stdio: 'pipe' });
  return out;
}
function dataDirWith(...entries) {
  const d = mkdtempSync(join(tmpdir(), 'advent-data-'));
  mkdirSync(d, { recursive: true });
  for (const e of entries) writeFileSync(join(d, `${e.date}.json`), JSON.stringify(e));
  return d;
}

test('build embeds data and escapes "<" so data cannot break out of the script tag', () => {
  const evil = { date: '2026-12-02', breaches: [{ org: '</script><img src=x onerror=alert(1)>', records: 1, data: 'x', via: 'y', spice: 1 }] };
  const out = build(dataDirWith({ date: '2026-12-01', breaches: [] }, evil), '2026-12-05T00:00:00Z');
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.ok(!html.includes('</script><img'));
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(existsSync(join(out, 'app.js')) && existsSync(join(out, 'logic.js')) && existsSync(join(out, 'styles.css')));
});

test('build ships both pages and the data feed, keeping "$" in data intact', () => {
  const money = { date: '2026-12-02', breaches: [{ org: "A$' $& $$ Co", records: 1, data: 'x', via: 'y', spice: 1 }] };
  const out = build(dataDirWith(money), '2026-12-05T00:00:00Z');
  for (const page of ['index.html', join('packs', 'index.html')]) {
    const html = readFileSync(join(out, page), 'utf8');
    assert.ok(html.includes(JSON.stringify(money.breaches[0].org)), page);
    assert.ok(!/__(DATA|V|TITLE)__/.test(html), page);
  }
  assert.equal(JSON.parse(readFileSync(join(out, 'data.json'), 'utf8')).days[2][0].org, money.breaches[0].org);
  assert.ok(existsSync(join(out, 'packs', 'packs.js')) && existsSync(join(out, 'packs', 'pack3d.js')));
});

test('build refuses to ship a day that has not happened yet in Sydney', () => {
  // 2026-12-10T12:00Z = 23:00 AEDT on the 10th, so day 11 is the future
  const d = dataDirWith({ date: '2026-12-10', breaches: [] }, { date: '2026-12-11', breaches: [] });
  assert.throws(() => build(d, '2026-12-10T12:00:00Z'), /future/);
});

test('build accepts the day that is just ending (23:00 Sydney)', () => {
  const d = dataDirWith({ date: '2026-12-10', breaches: [] });
  assert.doesNotThrow(() => build(d, '2026-12-10T12:00:00Z'));
});

test('every card picture is credited, on disk and used by some breach', () => {
  const art = loadArt(root);
  const keys = new Set(Object.values(loadDays(join(root, 'data', 'breaches'), loadSite(root))).flat()
    .map((b) => logic.cardKey(b.org.replace(/\(.*?\)/g, ''))));
  for (const key of Object.keys(art)) assert.ok(keys.has(key), `${key} matches no breach`);
});
