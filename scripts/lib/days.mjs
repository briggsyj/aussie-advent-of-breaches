// Small pure helpers shared by status.mjs, check-day.mjs and the tests.

/** Days from 1 to today that have no data file. `have` is an array/Set of day numbers. */
export function missingDays(today, have) {
  const got = new Set(have);
  const out = [];
  for (let d = 1; d <= today; d++) if (!got.has(d)) out.push(d);
  return out;
}

/** Turns [1,2,3,7,9,10] into "1-3, 7, 9-10". */
export function ranges(days) {
  const out = [];
  for (let i = 0; i < days.length; i++) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    out.push(j > i ? `${days[i]}-${days[j]}` : String(days[i]));
    i = j;
  }
  return out.join(', ');
}

/** The date of a day number: day 1 is 1 December `year`, and the count runs on into later years. */
export const isoDay = (day, year) => new Date(Date.UTC(year, 11, day)).toISOString().slice(0, 10);

/**
 * Judges the HTTP status from fetching a cited source.
 *  ok       reachable
 *  dead     404 / 410: the page does not exist (a hallucinated link looks like this)
 *  blocked  401 / 403 / 429 / 451 etc: many news sites refuse bots, so this proves nothing
 *  error    5xx
 */
export function classifyStatus(status) {
  if (status >= 200 && status < 400) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  if (status >= 500) return 'error';
  return 'blocked';
}
