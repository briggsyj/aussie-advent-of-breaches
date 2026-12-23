#!/usr/bin/env node
// Builds the static site into dist/.
//   node scripts/build.mjs                build from data/breaches
//   node scripts/build.mjs --sample       build from data/sample (fictional, clearly badged, future days allowed)
//   node scripts/build.mjs --now <ISO>    pretend it is this instant (tests)
//   node scripts/build.mjs --data <dir>   read day files from another folder (tests)
import { mkdirSync, rmSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadSite, loadDays, loadStamps, loadArt, logic } from './lib/data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const sample = flag('--sample');
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const out = resolve(root, opt('--out', 'dist'));
const site = loadSite(root);
const dataDir = opt('--data') ? join(process.cwd(), opt('--data')) : join(root, 'data', sample ? 'sample' : 'breaches');
const days = loadDays(dataDir, site);

// Safety net: never ship a day that has not happened yet (Sydney time).
const today = logic.todayDoor(now, site.timezone, site.year);
if (!sample) {
  const future = Object.keys(days).map(Number).filter((d) => d > today);
  if (future.length) throw new Error(`Refusing to build: days ${future.join(', ')} are in the future (${site.timezone}).`);
}

const data = {
  edition: site.edition, year: site.year, timezone: site.timezone, title: site.title,
  builtAt: now.toISOString(), sample, days, updated: loadStamps(dataDir, site), art: loadArt(root),
};
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const code = ['app.js', 'party.js', 'logic.js', 'styles.css', 'packs/packs.js', 'packs/pack3d.js', 'packs/packs.css'].map((f) => readFileSync(join(root, 'src', f), 'utf8')).join('');
const version = createHash('sha256').update(json + code).digest('hex').slice(0, 10);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['styles.css', 'app.js', 'logic.js', 'party.js']) copyFileSync(join(root, 'src', f), join(out, f));
// Functions as replacements, so "$" in the data is never read as a replacement pattern.
const page = (from, to) => writeFileSync(
  join(out, to),
  readFileSync(join(root, 'src', from), 'utf8').replaceAll('__V__', version).replaceAll('__TITLE__', () => site.title).replace('__DATA__', () => json),
);
page('index.html', 'index.html');
mkdirSync(join(out, 'packs'), { recursive: true });
for (const f of ['packs.js', 'pack3d.js', 'packs.css']) copyFileSync(join(root, 'src', 'packs', f), join(out, 'packs', f));
page(join('packs', 'index.html'), join('packs', 'index.html'));
mkdirSync(join(out, 'art'), { recursive: true });
for (const a of Object.values(data.art)) copyFileSync(join(root, 'data', 'art', a.file), join(out, 'art', a.file));
// The packs page re-reads this to notice new breaches without a reload.
writeFileSync(join(out, 'data.json'), JSON.stringify(data) + '\n');
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(join(out, 'version.json'), JSON.stringify({ edition: site.edition, version, builtAt: data.builtAt, days: Object.keys(days).map(Number).sort((a, b) => a - b) }, null, 2) + '\n');

console.log(`Built ${out}: ${Object.keys(days).length} day(s) of data, edition ${site.edition}, version ${version}${sample ? ' [SAMPLE DATA]' : ''}`);
