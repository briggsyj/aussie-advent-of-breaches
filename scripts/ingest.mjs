#!/usr/bin/env node
// Daily ingest hook. Run by CI just before the build.
//
//   node scripts/ingest.mjs [--date YYYY-MM-DD]
//
// Contract: afterwards data/breaches/<date>.json must exist (see README for the shape).
// Sources, in priority order:
//   1. INGEST_COMMAND (a shell command, e.g. your own pipeline). It runs with INGEST_DATE=<date>
//      and INGEST_OUT=<file> set and must write the day file to INGEST_OUT.
//   2. ANTHROPIC_API_KEY: Claude + web search researches the day (scripts/lib/ingest-ai.mjs).
//   3. Neither: logs a warning and exits 0, so the day's door stays locked.
// Whatever produced it, the file is validated before it is accepted.
import { existsSync, mkdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, validateDay, logic } from './lib/data.mjs';
import { generateDay } from './lib/ingest-ai.mjs';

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
const apiKey = process.env.ANTHROPIC_API_KEY;
const fail = (title, msg) => { console.error(`::error title=${title}::${String(msg).split('\n')[0]}`); process.exit(1); };

if (cmd) {
  mkdirSync(dir, { recursive: true });
  try {
    execSync(cmd, { stdio: 'inherit', env: { ...process.env, INGEST_DATE: date, INGEST_OUT: out } });
    if (!existsSync(out)) throw new Error(`INGEST_COMMAND ran but did not write ${out}`);
    validateDay(JSON.parse(readFileSync(out, 'utf8')), `${date}.json`, site); // throws if malformed
  } catch (err) {
    rmSync(out, { force: true }); // never leave a bad file behind
    fail('Ingest failed', err.message);
  }
  console.log(`Ingested ${out}`);
} else if (apiKey) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const cfg = { ...(site.ingest || {}), fallbacks: process.env.INGEST_FALLBACKS !== 'off' };
  if (process.env.INGEST_MODEL) cfg.model = process.env.INGEST_MODEL;
  try {
    const r = await generateDay({ client: new Anthropic(), date, site, cfg, log: (m) => console.log(m) });
    mkdirSync(dir, { recursive: true });
    const entry = { ...r.entry, meta: { generatedBy: cfg.model || 'claude-opus-5-6', generatedAt: new Date().toISOString(), searches: r.searches } };
    writeFileSync(out, JSON.stringify(entry, null, 2) + '\n');
    validateDay(JSON.parse(readFileSync(out, 'utf8')), `${date}.json`, site);
    console.log(`Ingested ${r.entry.breaches.length} breach(es) for ${date} after ${r.searches} search(es); tokens in/out ${r.usage.input}/${r.usage.output}.`);
    r.dropped.forEach((d) => console.log(`::notice title=Dropped by checks::${d}`));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const lines = [`### Ingest ${date}`, '', `${r.entry.breaches.length} breach(es), ${r.searches} search(es), ${r.dropped.length} dropped by checks.`, ''];
      r.entry.breaches.forEach((b) => lines.push(`- **${b.org}** (spice ${b.spice}): ${b.data}. [source](${b.source})`));
      if (r.dropped.length) lines.push('', 'Dropped:', ...r.dropped.map((d) => `- ${d}`));
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }
  } catch (err) {
    rmSync(out, { force: true });
    fail('Ingest failed', err.message || err);
  }
} else {
  console.log(`::warning title=No ingest configured::Nothing wrote data/breaches/${date}.json, so door ${dd} will stay locked. Add the ANTHROPIC_API_KEY repository secret (or an INGEST_COMMAND variable); see README.`);
}
