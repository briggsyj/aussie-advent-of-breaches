#!/usr/bin/env node
// Adds breaches to a day file and records when it changed.
//   npm run add -- '<breach or [breaches] as JSON>'        today (Sydney time)
//     --date YYYY-MM-DD   file under an earlier day
//     --followup          allow an organisation already listed on another day (real new development)
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, validateDay, logic } from './lib/data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const site = loadSite(root);
const now = new Date();
const z = logic.zonedDate(now, site.timezone);
const pad = (n) => String(n).padStart(2, '0');
const di = args.indexOf('--date');
const date = di >= 0 ? args[di + 1] : `${z.y}-${pad(z.m)}-${pad(z.d)}`;
const followup = args.includes('--followup');
const json = args.find((a) => a.startsWith('{') || a.startsWith('['));
const fail = (m) => { console.error(m); process.exit(1); };

if (!json) fail('Pass the breach as JSON: {"org","records","data","via","spice","source"}');
if (!(date <= `${z.y}-${pad(z.m)}-${pad(z.d)}`)) fail(`${date} has not happened yet in ${site.timezone}`);
let incoming;
try { incoming = [].concat(JSON.parse(json)); } catch (e) { fail(`Not valid JSON: ${e.message}`); }
if (incoming.some((b) => !b || !b.source)) fail('Every breach needs a "source" URL');

// "Golf Australia (findings)" and "golf australia" are the same organisation.
const key = (s) => String(s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const dir = join(root, 'data', 'breaches');
const seen = new Map();
for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))) {
  for (const b of JSON.parse(readFileSync(join(dir, f), 'utf8')).breaches) {
    if (!seen.has(key(b.org))) seen.set(key(b.org), new Set());
    seen.get(key(b.org)).add(f.slice(0, 10));
  }
}

const file = join(dir, `${date}.json`);
const entry = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { date, breaches: [] };
let added = 0;
for (const b of incoming) {
  const on = seen.get(key(b.org));
  if (on?.has(date)) console.log(`skip ${b.org}: already on ${date}`);
  else if (on && !followup) console.log(`skip ${b.org}: already on ${[...on].join(', ')} (use --followup only for a real new development)`);
  else {
    entry.breaches.push(b);
    seen.set(key(b.org), new Set([...(on || []), date]));
    added++;
  }
}
if (!added) { console.log('Nothing new. No files changed.'); process.exit(0); }

const out = { date, updated: now.toISOString(), breaches: entry.breaches };
try { validateDay(out, `${date}.json`, site); } catch (e) { fail(e.message); }
writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
console.log(`Added ${added} to ${date}.`);
