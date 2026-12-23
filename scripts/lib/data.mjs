import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const logic = createRequire(import.meta.url)('../../src/logic.js');
export { logic };

export function loadSite(root) {
  const site = JSON.parse(readFileSync(join(root, 'data', 'site.json'), 'utf8'));
  for (const k of ['edition', 'year', 'timezone', 'title']) {
    if (!site[k]) throw new Error(`data/site.json is missing "${k}"`);
  }
  return site;
}

const isStr = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Throws a readable Error if a day file is malformed. Returns the day number. */
export function validateDay(entry, file, site) {
  const where = `${file}:`;
  if (!entry || typeof entry !== 'object') throw new Error(`${where} not an object`);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entry.date || '');
  if (!m) throw new Error(`${where} "date" must be YYYY-MM-DD`);
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const day = logic.dayNumber(y, mo, d, site.year);
  if (day < 1 || logic.isoDay(day, site.year) !== entry.date) {
    throw new Error(`${where} date ${entry.date} is not a real date from 1 December ${site.year}`);
  }
  if (entry.updated !== undefined && !(typeof entry.updated === 'string' && !Number.isNaN(Date.parse(entry.updated)))) {
    throw new Error(`${where} "updated" must be an ISO date-time`);
  }
  if (!file.endsWith(`${entry.date}.json`)) throw new Error(`${where} filename must be ${entry.date}.json`);
  if (!Array.isArray(entry.breaches) || entry.breaches.length > 20) {
    throw new Error(`${where} "breaches" must be an array of at most 20 items (use [] for a quiet day)`);
  }
  entry.breaches.forEach((b, i) => {
    const at = `${where} breaches[${i}]`;
    if (!isStr(b.org, 120)) throw new Error(`${at}.org must be a non-empty string (max 120)`);
    if (!(b.records === null || (Number.isInteger(b.records) && b.records >= 0))) {
      throw new Error(`${at}.records must be a whole number >= 0, or null if unknown`);
    }
    if (!isStr(b.data, 160)) throw new Error(`${at}.data must be a non-empty string (max 160)`);
    if (!isStr(b.via, 120)) throw new Error(`${at}.via must be a non-empty string (max 120)`);
    if (!(Number.isInteger(b.spice) && b.spice >= 1 && b.spice <= 5)) throw new Error(`${at}.spice must be 1-5`);
    if (b.flavor !== undefined && !isStr(b.flavor, 80)) throw new Error(`${at}.flavor must be a short string (max 80)`);
    if (b.source !== undefined) {
      let u;
      try { u = new URL(b.source); } catch { /* handled below */ }
      if (!u || u.protocol !== 'https:' || b.source.length > 300) throw new Error(`${at}.source must be an https URL (max 300)`);
    }
  });
  return day;
}

/** Reads every YYYY-MM-DD.json in dir. Returns { [day]: breaches[] }. */
export function loadDays(dir, site) {
  const days = {};
  if (!existsSync(dir)) return days;
  for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()) {
    const entry = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const day = validateDay(entry, f, site);
    days[day] = entry.breaches.map((b) => ({
      org: b.org, records: b.records, data: b.data, via: b.via, spice: b.spice, ...(b.source ? { source: b.source } : {}), ...(b.flavor ? { flavor: b.flavor } : {}),
    }));
  }
  return days;
}

/** { [day]: ISO time that day's list last changed }, for day files that record it. */
export function loadStamps(dir, { year }) {
  const stamps = {};
  if (!existsSync(dir)) return stamps;
  for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))) {
    const { updated } = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const [y, m, d] = f.slice(0, 10).split('-').map(Number);
    if (updated) stamps[logic.dayNumber(y, m, d, year)] = updated;
  }
  return stamps;
}

/** data/card-art.json: one picture identifying each organisation, with its source and credit. */
export function loadArt(root) {
  const manifest = join(root, 'data', 'card-art.json');
  if (!existsSync(manifest)) return {};
  const art = {};
  for (const [key, a] of Object.entries(JSON.parse(readFileSync(manifest, 'utf8')))) {
    const bad = (why) => { throw new Error(`data/card-art.json "${key}": ${why}`); };
    if (!/^[a-z0-9-]+\.(jpg|png)$/.test(a.file || '')) bad('"file" must be a simple .jpg or .png name');
    if (!existsSync(join(root, 'data', 'art', a.file))) bad(`data/art/${a.file} is missing`);
    if (!['cover', 'contain', 'icon'].includes(a.fit)) bad('"fit" must be cover, contain or icon');
    if (!isStr(a.credit, 80) || !isStr(a.license, 40)) bad('needs "credit" and "license"');
    if (!/^https:\/\//.test(a.page || '')) bad('"page" must be the https page the image came from');
    art[key] = { file: a.file, fit: a.fit, credit: a.credit, license: a.license, page: a.page };
  }
  return art;
}
