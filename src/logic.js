/* Shared by the browser (window.AdventLogic) and Node (require). No dependencies. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AdventLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LAST_DOOR = 24;

  /** Calendar date (y, m, d) of an instant in an IANA time zone. */
  function zonedDate(now, tz) {
    var f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    var o = {};
    f.formatToParts(now).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day };
  }

  /** Which December day it is: 0 before December `year`, 25 after the 24th (and after the year). */
  function todayDoor(now, tz, year) {
    var p = zonedDate(now, tz);
    if (p.y < year || (p.y === year && p.m < 12)) return 0;
    if (p.y === year && p.m === 12) return Math.min(p.d, LAST_DOOR + 1);
    return LAST_DOOR + 1;
  }

  /**
   * State of every door.
   *  future   - its date has not arrived. Never openable.
   *  missing  - a past day with no report filed. Never openable.
   *  open     - a past day with a report: shown open.
   *  featured - today's door, the one you peel, even before anything has been filed for it.
   *             After the 24th it is the last day with a report.
   * A door is never openable before its date.
   */
  function computeDoors(today, published) {
    var pub = {};
    var latest = today >= 1 && today <= LAST_DOOR ? today : 0;
    published.forEach(function (d) {
      pub[d] = true;
      if (today > LAST_DOOR && d <= LAST_DOOR && d > latest) latest = d;
    });
    var doors = [];
    for (var d = 1; d <= LAST_DOOR; d++) {
      var state;
      if (d > today) state = 'future';
      else if (d === latest) state = 'featured';
      else state = pub[d] ? 'open' : 'missing';
      doors.push({ day: d, state: state });
    }
    return { today: today, latest: latest, doors: doors };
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

  return { brandHues: brandHues, RARITIES: RARITIES, rarityOf: rarityOf, cardKey: cardKey, sortCards: sortCards, unpulled: unpulled, LAST_DOOR: LAST_DOOR, zonedDate: zonedDate, todayDoor: todayDoor, computeDoors: computeDoors, formatRecords: formatRecords };
});
