#!/usr/bin/env node
// Daily ingest hook. Run by CI just before the build.
//
//   node scripts/ingest.mjs [--date YYYY-MM-DD]
//
// Contract: afterwards data/breaches/<date>.json must exist (see README for the shape).
// This repo does not ship a news source. Plug yours in by setting INGEST_COMMAND (a repository
// variable in CI). It runs through the shell with INGEST_DATE=<date> and INGEST_OUT=<file> set,
// and must write the day file to INGEST_OUT. The result is validated before it is accepted.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, validateDay, logic } from './lib/data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = loadSite(root);
const argDate = process.argv.includes('--date') ? process.argv[process.argv.indexOf('--date') + 1] : '';
let date = argDate;
if (!date) {
  const p = logic.zonedDate(new Date(), site.timezone);
  date = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad --date "${date}"`);

const dir = join(root, 'data', 'breaches');
const out = join(dir, `${date}.json`);
const [, mo, dd] = date.split('-').map(Number);
if (+date.slice(0, 4) !== site.year || mo !== 12 || dd < 1 || dd > logic.LAST_DOOR) {
  console.log(`${date} is outside 1-24 December ${site.year}. Nothing to ingest.`);
  process.exit(0);
}
if (existsSync(out)) {
  console.log(`${out} already exists. Nothing to do.`);
  process.exit(0);
}

const cmd = process.env.INGEST_COMMAND;
if (!cmd) {
  console.log(`::warning title=No ingest configured::Nothing wrote data/breaches/${date}.json, so door ${dd} will stay locked. Set the INGEST_COMMAND repository variable (see README).`);
  process.exit(0);
}

mkdirSync(dir, { recursive: true });
try {
  execSync(cmd, { stdio: 'inherit', env: { ...process.env, INGEST_DATE: date, INGEST_OUT: out } });
  if (!existsSync(out)) throw new Error(`INGEST_COMMAND ran but did not write ${out}`);
  validateDay(JSON.parse(readFileSync(out, 'utf8')), `${date}.json`, site); // throws if malformed
} catch (err) {
  rmSync(out, { force: true }); // never leave a bad file behind
  console.error(`::error title=Ingest failed::${String(err.message).split('\n')[0]}`);
  process.exit(1);
}
console.log(`Ingested ${out}`);
