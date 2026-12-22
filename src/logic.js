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
   *  awaiting - its date has arrived but today's leaks are not in yet. Never openable.
   *  missing  - a past day with no report filed. Never openable.
   *  open     - a past day with a report: shown open.
   *  featured - the latest day with a report: the one door you peel.
   * A door is only ever openable if its date has arrived AND its report exists.
   */
  function computeDoors(today, published) {
    var pub = {};
    var latest = 0;
    published.forEach(function (d) {
      pub[d] = true;
      if (d <= today && d <= LAST_DOOR && d > latest) latest = d;
    });
    var doors = [];
    for (var d = 1; d <= LAST_DOOR; d++) {
      var state;
      if (d > today) state = 'future';
      else if (!pub[d]) state = d === today ? 'awaiting' : 'missing';
      else if (d === latest) state = 'featured';
      else state = 'open';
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

  return { LAST_DOOR: LAST_DOOR, zonedDate: zonedDate, todayDoor: todayDoor, computeDoors: computeDoors, formatRecords: formatRecords };
});
