#!/usr/bin/env node
// Checks a day file before it is committed: same validation the build applies, plus a check that
// each cited source link exists. Exit 1 if the file is invalid or a link is dead (404/410).
//   node scripts/check-day.mjs 2026-12-22 [--offline]
// Many news sites refuse automated requests (403/429); those only warn.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, validateDay, logic } from './lib/data.mjs';
import { classifyStatus } from './lib/days.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const date = process.argv[2];
const offline = process.argv.includes('--offline');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) { console.error('usage: node scripts/check-day.mjs YYYY-MM-DD [--offline]'); process.exit(2); }

const site = loadSite(root);
const file = join(root, 'data', 'breaches', `${date}.json`);
if (!existsSync(file)) { console.error(`FAIL: ${file} does not exist`); process.exit(1); }

let entry, problems = 0;
try {
  entry = JSON.parse(readFileSync(file, 'utf8'));
  const day = validateDay(entry, `${date}.json`, site);
  const today = logic.todayDoor(new Date(), site.timezone, site.year);
  if (day > today) throw new Error(`door ${day} is in the future (door ${today} today in ${site.timezone})`);
  console.log(`ok   format: ${entry.breaches.length} breach(es) for ${date}`);
} catch (err) { console.error(`FAIL format: ${err.message}`); process.exit(1); }

const missing = entry.breaches.filter((b) => !b.source);
if (missing.length) { console.error(`FAIL: ${missing.length} item(s) have no "source" link: ${missing.map((b) => b.org).join(', ')}`); process.exit(1); }

const seen = new Set();
for (const b of entry.breaches) {
  if (seen.has(b.source)) console.log(`warn ${b.org}: same source as another item (${b.source})`);
  seen.add(b.source);
}

if (offline) { console.log('skip sources: --offline'); process.exit(0); }

let reached = 0;
for (const b of entry.breaches) {
  let label, status;
  try {
    const res = await fetch(b.source, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'aussie-advent-of-breaches link check', accept: 'text/html,*/*' } });
    status = res.status; label = classifyStatus(status); reached++;
  } catch (err) { label = 'unreachable'; status = String(err.cause?.code || err.name); }
  if (label === 'dead') { problems++; console.error(`FAIL ${b.org}: ${b.source} -> ${status} (page does not exist)`); }
  else if (label === 'ok') console.log(`ok   ${b.org}: ${status}`);
  else console.log(`warn ${b.org}: ${b.source} -> ${status} (${label}; could not confirm)`);
}
if (entry.breaches.length && !reached) console.log('warn: no source could be reached from here, so links are unverified (network may be restricted).');
process.exit(problems ? 1 : 0);
