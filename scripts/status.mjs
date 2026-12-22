#!/usr/bin/env node
// Shows which days have a data file and which are missing, as of now in Sydney.
//   node scripts/status.mjs           human readable
//   node scripts/status.mjs --json    {"today":22,"date":"2026-12-22","have":[...],"missing":[...]}
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, loadDays, logic } from './lib/data.mjs';
import { missingDays, ranges, isoDay } from './lib/days.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = loadSite(root);
const have = Object.keys(loadDays(join(root, 'data', 'breaches'), site)).map(Number).sort((a, b) => a - b);
const now = logic.zonedDate(new Date(), site.timezone);
const today = logic.todayDoor(new Date(), site.timezone, site.year);
const missing = missingDays(today, have);
const date = `${now.y}-${String(now.m).padStart(2, '0')}-${String(now.d).padStart(2, '0')}`;

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ date, today, have, missing, missingDates: missing.map((d) => isoDay(d, site.year)) }));
} else {
  console.log(`Now in ${site.timezone}: ${date} (door ${today > 24 ? 'past the 24th' : today || 'not started'})`);
  console.log(`Have:    ${have.length ? ranges(have) : 'none'}`);
  console.log(`Missing: ${missing.length ? ranges(missing) + '  ->  ' + missing.map((d) => isoDay(d, site.year)).join(' ') : 'none'}`);
}
