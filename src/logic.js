/* Shared by the browser (window.AdventLogic) and Node (require). No dependencies. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AdventLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Days are numbered from 1 December of the starting year and keep counting: 24 is Christmas Eve,
     32 is New Year's Day. Saved progress and data are keyed by this number. */
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function dayNumber(y, m, d, year) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(year, 11, 1)) / 864e5) + 1; }
  function dayDate(n, year) {
    var t = new Date(Date.UTC(year, 11, n));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  function isoDay(n, year) { return new Date(Date.UTC(year, 11, n)).toISOString().slice(0, 10); }
  /** "Dec 5", or "Dec 5 2026" once that is no longer this year. */
  function dayLabel(n, year, today) {
    var p = dayDate(n, year), now = today > 0 ? dayDate(today, year).y : p.y;
    return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d + (p.y === now ? '' : ' ' + p.y);
  }
  /** Months since the starting December: 0 is that December, 1 the January after. */
  function monthOf(n, year) { var p = dayDate(Math.max(1, n), year); return (p.y - year) * 12 + p.m - 12; }
  /** The days of one of those months. */
  function monthInfo(month, year) {
    var y = year + Math.floor((month + 11) / 12), m = (month + 11) % 12 + 1;
    var first = dayNumber(y, m, 1, year);
    return { y: y, m: m, name: MONTHS[m - 1], first: first, count: dayNumber(y, m + 1, 1, year) - first };
  }

  /** Calendar date (y, m, d) of an instant in an IANA time zone. */
  function zonedDate(now, tz) {
    var f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    var o = {};
    f.formatToParts(now).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day };
  }

  /** Today's day number, or 0 before 1 December `year`. */
  function todayDoor(now, tz, year) {
    var p = zonedDate(now, tz);
    return Math.max(0, dayNumber(p.y, p.m, p.d, year));
  }

  /**
   * State of every door in one month.
   *  future   - its date has not arrived. Never openable.
   *  missing  - a past day with no report filed. Never openable.
   *  open     - a past day with a report: shown open.
   *  featured - today's door, the one you peel, even before anything has been filed for it.
   * A door is never openable before its date.
   */
  function computeDoors(today, published, month, year) {
    var pub = {}, info = monthInfo(month, year), doors = [];
    published.forEach(function (d) { pub[d] = true; });
    var latest = today >= 1 ? today : 0;
    for (var d = info.first; d < info.first + info.count; d++) {
      var state;
      if (d > today) state = 'future';
      else if (d === latest) state = 'featured';
      else state = pub[d] ? 'open' : 'missing';
      doors.push({ day: d, state: state });
    }
    return { today: today, latest: latest, month: month, doors: doors };
  }

  function formatRecords(n) {
    if (n === null || n === undefined) return 'unknown';
    if (n >= 1e9) return +(n / 1e9).toFixed(1) + 'B';
    if (n >= 1e6) return +(n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return +(n / 1e3).toFixed(1) + 'K';
    return String(n);
  }

  /* ---------- booster packs ---------- */
  var RARITIES = ['common', 'uncommon', 'rare', 'mythic'];
  /** Severity 1-2 is common, 3 uncommon, 4 rare, 5 mythic. */
  function rarityOf(spice) { return spice >= 5 ? 3 : spice === 4 ? 2 : spice === 3 ? 1 : 0; }
  /** What identifies a card within its day. */
  function cardKey(org) { return String(org).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
  /** Least rare first; then by severity, size and name. */
  function sortCards(list) {
    return list.slice().sort(function (a, b) {
      return a.spice - b.spice || (a.records || 0) - (b.records || 0) || a.org.localeCompare(b.org);
    });
  }
  /** The day's breaches not yet in any ripped pack: what the next pack holds. */
  function unpulled(list, pulledKeys) {
    var seen = {};
    pulledKeys.forEach(function (k) { seen['$' + k] = true; });
    return sortCards(list.filter(function (b) {
      var k = '$' + cardKey(b.org);
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    }));
  }

  // The one or two hues that stand for a picture (a company's colours, from its logo): the most
  // common among its colourful pixels. Takes canvas RGBA bytes; white, black and grey do not count.
  function brandHues(rgba) {
    var bins = [], i, k;
    for (i = 0; i < 24; i++) bins.push({ i: i, weight: 0, sum: 0 });
    for (i = 0; i + 3 < rgba.length; i += 4) {
      var r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], max = Math.max(r, g, b), range = max - Math.min(r, g, b);
      if (rgba[i + 3] < 128 || max < 60 || range < 40) continue;
      var hue = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
      hue = (hue * 60 + 360) % 360;
      k = Math.floor(hue / 15) % 24;
      bins[k].weight += range; bins[k].sum += hue * range;
    }
    var ranked = bins.filter(function (x) { return x.weight; }).sort(function (a, b) { return b.weight - a.weight; });
    if (!ranked.length) return [];
    var first = ranked[0];
    var second = ranked.filter(function (x) {
      var gap = Math.abs(x.i - first.i);
      return Math.min(gap, 24 - gap) >= 3 && x.weight >= first.weight * 0.12;
    })[0];
    return [first, second].filter(Boolean).map(function (x) { return Math.round(x.sum / x.weight) % 360; });
  }

  return { brandHues: brandHues, RARITIES: RARITIES, rarityOf: rarityOf, cardKey: cardKey, sortCards: sortCards, unpulled: unpulled, dayNumber: dayNumber, dayDate: dayDate, isoDay: isoDay, dayLabel: dayLabel, monthOf: monthOf, monthInfo: monthInfo, zonedDate: zonedDate, todayDoor: todayDoor, computeDoors: computeDoors, formatRecords: formatRecords };
});
