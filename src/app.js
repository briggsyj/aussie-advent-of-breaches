/* Aussie Advent of Breaches: vanilla JS, no dependencies.
   All breach text is untrusted: it is only ever inserted with textContent / createTextNode. */
(function () {
  'use strict';

  var L = window.AdventLogic;
  var DATA = JSON.parse(document.getElementById('advent-data').textContent);
  var Party = window.AdventParty;
  var KEY = 'aussie-advent:' + DATA.edition; // progress is remembered per edition
  var published = Object.keys(DATA.days).map(Number);
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isLocal = ['localhost', '127.0.0.1'].indexOf(location.hostname) >= 0;
  var qs = new URLSearchParams(location.search);

  // The shuffled order of the doors, by day of the month; letters are decorations.
  var BASE = [7, 28, 15, 'a', 2, 19, 31, 11, 24, 4, 26, 13, 'b', 21, 1, 30, 9, 17, 6, 25, 23, 'c', 12, 3, 29, 20, 16, 8, 14, 27, 22, 5, 10, 18];
  var DECOR = { a: ['tree', 'Fragile!'], b: ['gift', 'Handle with care'], c: ['star', 'Ho ho hold on'] };
  var ICONS = {
    tree: '<svg width="54" height="64" viewBox="0 0 54 64" aria-hidden="true"><path d="M27 6 12 26h8L8 44h13L10 58h34L33 44h13L34 26h8Z" fill="#2E8B63"/><rect x="23" y="56" width="8" height="8" fill="#8A5A34"/><circle cx="27" cy="6" r="4" fill="#F7D27A"/><circle cx="22" cy="34" r="2.5" fill="#FF6B6B"/><circle cx="33" cy="47" r="2.5" fill="#F7D27A"/></svg>',
    gift: '<svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true"><rect x="8" y="24" width="44" height="32" rx="3" fill="#B3202E"/><rect x="5" y="16" width="50" height="12" rx="3" fill="#D5303F"/><rect x="26" y="16" width="8" height="40" fill="#F7D27A"/><path d="M30 16c-8-12-18-6-12 0ZM30 16c8-12 18-6 12 0Z" fill="#F7D27A"/></svg>',
    star: '<svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true"><path d="m30 6 7.4 15.6 17 2.2-12.4 11.8 3.1 16.9L30 44.2 14.9 52.5 18 35.6 5.6 23.8l17-2.2Z" fill="#F7D27A"/></svg>',
    lock: '<svg width="18" height="20" viewBox="0 0 16 18" fill="none" stroke="#FFF4DC" stroke-width="1.8" aria-hidden="true"><rect x="2" y="8" width="12" height="9" rx="1.5"/><path d="M5 8V5a3 3 0 0 1 6 0v3"/></svg>',
    peel: '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#FFF4DC" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 18 4 4M14 4H4v10"/></svg>',
  };
  var TIPS = [
    'Use a password manager, with one unique password per site.',
    'Turn on two-factor sign-in wherever it is offered.',
    'Sign up for breach alerts on your email address.',
    'If an ID number leaks, consider freezing your credit.',
    'Log out of, and delete, apps you no longer use.',
    'Got a "we were hacked" email? Go to the site yourself, never via the link.',
  ];
  var BITS = ['0101', '✦', 'pwd', '✧', 'PII', '•', '@', '✦', 'SSN', '✧', '$', '•', '#', '✦'];
  var BIT_COLORS = ['#F7D27A', '#FF8A8A', '#FFF4DC', '#9BE0BF'];
  var BULBS = ['#FF5C5C', '#F7D27A', '#4FD1A1', '#6CB6FF'];

  /* ---------- helpers ---------- */
  function h(tag, props, kids) {
    var el = document.createElement(tag);
    for (var k in props || {}) {
      var v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  function svg(markup) { var t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; }
  function pips(spice, on, off) {
    var out = [];
    for (var i = 1; i <= 5; i++) out.push(h('span', { class: 'pip', style: 'background:' + (i <= spice ? on : off) }));
    return out;
  }

  /* ---------- progress (localStorage, per edition) ---------- */
  function loadProgress() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY));
      if (o && Array.isArray(o.opened)) return { opened: o.opened.filter(function (d) { return Number.isInteger(d); }) };
    } catch (e) { /* private mode, corrupt value */ }
    return { opened: [] };
  }
  function saveProgress() { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, opened: progress.opened })); } catch (e) { /* ignore */ } }
  function dropOldEditions() {
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('aussie-advent:') === 0 && k !== KEY) localStorage.removeItem(k); });
    } catch (e) { /* ignore */ }
  }
  var progress = loadProgress();
  if (isLocal && qs.has('reset')) { progress.opened = []; saveProgress(); }
  dropOldEditions();

  /* ---------- state ---------- */
  var ctx, sel = 0, view = 0;
  function dom(day) { return L.dayDate(day, DATA.year).d; }
  function label(day) { return L.dayLabel(day, DATA.year, ctx.today); }
  function monthName(day) { return L.monthInfo(L.monthOf(day, DATA.year), DATA.year).name; }
  function lastMonth() { return L.monthOf(ctx.today, DATA.year); }
  function currentToday() {
    if (isLocal && qs.has('today')) return +qs.get('today');
    return L.todayDoor(new Date(), DATA.timezone, DATA.year);
  }
  function isOpened(d) { return progress.opened.indexOf(d) >= 0; }
  function defaultSel() {
    for (var i = ctx.doors.length - 1; i >= 0; i--) {
      var d = ctx.doors[i];
      if (d.state === 'open' || (d.state === 'featured' && isOpened(d.day))) return d.day;
    }
    // A month that has nothing to show yet: the last day with a report before it.
    return published.filter(function (d) { return d < ctx.today; }).sort(function (a, b) { return b - a; })[0] || 0;
  }

  /* ---------- toast ---------- */
  var toastEl = document.getElementById('toast'), toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3400);
  }

  /* ---------- peel geometry: fold a rectangle along the perpendicular bisector of corner C -> pointer P ---------- */
  function geom(W, H, C, P) {
    var dx = P[0] - C[0], dy = P[1] - C[1], len = Math.hypot(dx, dy);
    if (len < 0.5) return null;
    var n = [dx / len, dy / len], M = [(C[0] + P[0]) / 2, (C[1] + P[1]) / 2];
    var f = function (X) { return (X[0] - M[0]) * n[0] + (X[1] - M[1]) * n[1]; };
    var rect = [[0, 0], [W, 0], [W, H], [0, H]];
    var clip = function (sg) {
      var out = [];
      for (var i = 0; i < 4; i++) {
        var a = rect[i], b = rect[(i + 1) % 4], fa = f(a) * sg, fb = f(b) * sg;
        if (fa >= 0) out.push(a);
        if ((fa >= 0) !== (fb >= 0)) { var t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      return out;
    };
    var poly = function (pts) {
      return pts.length < 3 ? 'polygon(0 0, 0 0, 0 0)' : 'polygon(' + pts.map(function (p) { return p[0].toFixed(1) + 'px ' + p[1].toFixed(1) + 'px'; }).join(', ') + ')';
    };
    var k = M[0] * n[0] + M[1] * n[1];
    var a = 1 - 2 * n[0] * n[0], b = -2 * n[0] * n[1], d = 1 - 2 * n[1] * n[1];
    var tf = 'matrix(' + [a, b, b, d, 2 * k * n[0], 2 * k * n[1]].map(function (v) { return v.toFixed(4); }).join(',') + ')';
    var v = [-n[0], -n[1]], th = Math.atan2(v[0], -v[1]);
    var Lh = Math.abs(W * Math.sin(th)) + Math.abs(H * Math.cos(th));
    var tF = ((M[0] - W / 2) * v[0] + (M[1] - H / 2) * v[1]) / Lh + 0.5;
    var pc = function (x) { return (Math.max(0, Math.min(1, x)) * 100).toFixed(1) + '%'; };
    var shade = 'linear-gradient(' + (th * 180 / Math.PI).toFixed(1) + 'deg, rgba(70,15,20,.5) ' + pc(tF) + ', rgba(70,15,20,.14) ' + pc(tF + 0.05) + ', rgba(255,244,220,.28) ' + pc(tF + 0.2) + ', rgba(255,244,220,0) ' + pc(tF + 0.45) + ')';
    var flutes = 'repeating-linear-gradient(90deg, #E5C3B0 0 2px, #F8E6D8 2px 7px)';
    return { flat: poly(clip(1)), flap: poly(clip(-1)), tf: tf, bg: shade + ', ' + flutes };
  }
  var easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var easeOutBack = function (t) { var c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  /* ---------- the peelable door ---------- */
  var peel = null; // { door, flat, wrap, flap, cell, day, C, P, W, H, op, drag, raf, finishing }

  function applyPeel() {
    var p = peel; if (!p) return;
    var g = p.C ? geom(p.W, p.H, p.C, p.P) : null;
    p.flat.style.clipPath = g ? g.flat : 'none';
    p.flap.style.clipPath = g ? g.flap : 'polygon(0 0, 0 0, 0 0)';
    p.flap.style.transform = g ? g.tf : 'none';
    p.flap.style.background = g ? g.bg : 'none';
    p.wrap.style.opacity = p.C ? p.op : 1;
    p.cell.style.zIndex = p.C ? 20 : '';
  }
  function tween(to, dur, ease, fade, done) {
    var p = peel; if (!p) return;
    cancelAnimationFrame(p.raf);
    var from = p.P.slice(), t0 = performance.now();
    var step = function (t) {
      if (peel !== p) return;
      var k = Math.min(1, (t - t0) / dur), e = ease(k);
      p.P = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      p.op = fade ? 1 - Math.max(0, (k - 0.55) / 0.45) : 1;
      applyPeel();
      if (k < 1) p.raf = requestAnimationFrame(step); else if (done) done();
    };
    p.raf = requestAnimationFrame(step);
  }
  function inward(C, W, H, s) { return [C[0] + (C[0] < W / 2 ? s : -s), C[1] + (C[1] < H / 2 ? s : -s)]; }
  function measure(p) { var r = p.door.getBoundingClientRect(); p.W = r.width; p.H = r.height; return r; }

  function onDown(e) {
    var p = peel; if (!p || p.finishing || (e.button != null && e.button > 0)) return;
    e.preventDefault();
    Party.unlock(); Party.tinkle();
    cancelAnimationFrame(p.raf);
    var r = measure(p), x = e.clientX - r.left, y = e.clientY - r.top;
    if (!p.C) p.C = [x < p.W / 2 ? 0 : p.W, y < p.H / 2 ? 0 : p.H];
    if (!p.P) p.P = inward(p.C, p.W, p.H, 22);
    p.op = 1;
    p.drag = { x: e.clientX, y: e.clientY, P0: p.P.slice() };
    p.door.classList.add('press');
    applyPeel();
  }
  function onMove(e) {
    var p = peel; if (!p || !p.drag) return;
    p.P = [p.drag.P0[0] + e.clientX - p.drag.x, p.drag.P0[1] + e.clientY - p.drag.y];
    applyPeel();
  }
  function onUp(e) {
    var p = peel; if (!p || !p.drag) return;
    var g = p.drag; p.drag = null;
    Party.unlock(); // touch screens count the lift, not the press, as the tap that allows sound
    p.door.classList.remove('press');
    if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return autoOpen();
    var prog = Math.hypot(p.P[0] - p.C[0], p.P[1] - p.C[1]) / Math.hypot(p.W, p.H);
    if (prog > 0.42) finish();
    else tween(p.C, 420, easeOutBack, false, function () { p.C = null; p.P = null; applyPeel(); });
  }
  function onEnter(e) {
    var p = peel; if (!p || p.drag || p.finishing || e.pointerType !== 'mouse' || reduceMotion) return;
    measure(p); p.C = [p.W, p.H]; p.P = p.C.slice(); p.op = 1;
    tween(inward(p.C, p.W, p.H, 30), 280, easeOutBack, false);
  }
  function onLeave() {
    var p = peel; if (!p || p.drag || p.finishing || !p.C) return;
    tween(p.C, 300, easeOutCubic, false, function () { p.C = null; p.P = null; applyPeel(); });
  }
  function autoOpen() {
    var p = peel; if (!p || p.finishing) return;
    Party.unlock();
    if (reduceMotion) return open(p.day);
    measure(p);
    if (!p.C) { p.C = [p.W, p.H]; p.P = [p.W - 24, p.H - 24]; }
    p.finishing = true; p.op = 1;
    var opp = [p.W - p.C[0], p.H - p.C[1]];
    tween([p.C[0] + (opp[0] - p.C[0]) * 2.15, p.C[1] + (opp[1] - p.C[1]) * 2.15], 900, easeInOut, true, function () { open(p.day); });
  }
  function finish() {
    var p = peel;
    var dx = p.P[0] - p.C[0], dy = p.P[1] - p.C[1], l = Math.hypot(dx, dy) || 1, D = Math.hypot(p.W, p.H) * 2.15;
    p.finishing = true;
    tween([p.C[0] + dx / l * D, p.C[1] + dy / l * D], 520, easeOutCubic, true, function () { open(p.day); });
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  function open(day) {
    // Defence in depth: only the featured (published, arrived) door can ever be opened.
    if (!ctx || day !== ctx.latest) return;
    if (!isOpened(day)) progress.opened.push(day);
    saveProgress();
    peel = null;
    sel = day;
    render({ animate: true });
  }

  /* ---------- cells ---------- */
  function decorCell(key) {
    var d = DECOR[key.charAt(0)];
    return h('div', { class: 'cell decor', 'aria-hidden': 'true' }, [svg(ICONS[d[0]]), d[1]]);
  }

  function openCell(day) {
    var list = DATA.days[day] || [];
    var worst = list.reduce(function (m, b) { return Math.max(m, b.spice); }, 0);
    var dd = (dom(day) < 10 ? '0' : '') + dom(day);
    var what = list.length === 1 ? 'leak' : list.length ? 'leaks' : 'a quiet day';
    return h('button', {
      class: 'cell past' + (sel === day ? ' sel' : ''), type: 'button', 'data-day': day, 'aria-pressed': sel === day ? 'true' : 'false',
      'aria-label': monthName(day) + ' ' + dom(day) + ': ' + list.length + (list.length === 1 ? ' breach' : ' breaches') + '. Show receipt.',
      onclick: function () { sel = day; renderGrid(); renderReceipt(); var b = grid.querySelector('[data-day="' + day + '"]'); if (b) b.focus(); },
    }, [
      h('span', { class: 'dd', text: monthName(day).slice(0, 3).toUpperCase() + ' ' + dd }),
      h('span', null, [h('span', { class: 'count', style: 'display:block', text: String(list.length) }), h('span', { class: 'sub', text: what })]),
      h('span', { class: 'pips', 'aria-hidden': 'true' }, pips(worst, '#FF8A8A', '#2D5C48')),
    ]);
  }

  function missingCell(day) {
    var dd = (dom(day) < 10 ? '0' : '') + dom(day);
    return h('div', { class: 'cell past missing', role: 'img', 'aria-label': monthName(day) + ' ' + dom(day) + ': no report filed' }, [
      h('span', { class: 'dd', text: monthName(day).slice(0, 3).toUpperCase() + ' ' + dd }),
      h('span', { class: 'sub', text: 'No report filed' }),
      h('span'),
    ]);
  }

  var wigTimers = {};
  function lockedCell(day, state) {
    var msg = 'Not yet! Door ' + dom(day) + ' opens ' + dom(day) + ' ' + monthName(day) + '.';
    var el = h('button', {
      class: 'cell sealed ' + (day % 2 ? 'grn' : 'red'), type: 'button', 'aria-disabled': 'true',
      'aria-label': 'Door ' + dom(day) + ', locked. ' + msg,
      onclick: function () {
        toast(msg);
        el.classList.remove('wig'); void el.offsetWidth; el.classList.add('wig');
        clearTimeout(wigTimers[day]); wigTimers[day] = setTimeout(function () { el.classList.remove('wig'); }, 460);
      },
    }, [h('span', { class: 'dash' }), h('span', { class: 'ribbon' }), h('span', { class: 'n', text: String(dom(day)) }), svg(ICONS.lock)]);
    return el;
  }

  function breachCard(b, delay, animate) {
    var sub = [b.data + ' \u00b7 via ' + b.via];
    return h('div', { class: 'card' + (animate ? ' rise' : ''), style: animate ? 'animation-delay:' + delay + 'ms' : null }, [
      h('div', { class: 'card-top' }, [h('span', { class: 'card-org', text: b.org }), h('span', { class: 'card-rec', text: L.formatRecords(b.records) })]),
      h('div', { class: 'card-sub' }, sub),
    ]);
  }

  // When that day's list last changed, in Sydney time: "As of 17:05".
  function asOf(day) {
    var at = (DATA.updated || {})[day];
    return at ? 'As of ' + new Date(at).toLocaleTimeString('en-AU', { timeZone: DATA.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
  }

  function featuredCell(day, animate) {
    var list = DATA.days[day] || [];
    var opened = isOpened(day);
    var filed = published.indexOf(day) >= 0;
    var asof = asOf(day);
    var cell = h('div', { class: 'cell big', id: 'featured' });
    var tray = h('div', { class: 'tray', 'aria-hidden': opened ? null : 'true' }, [
      h('div', { class: 'tray-head' }, [h('span', { class: 'tray-day', text: label(day) }), h('span', { class: 'tray-meta', text: 'TODAY \u00b7 ' + list.length + (list.length === 1 ? ' LEAK' : ' LEAKS') })]),
      asof ? h('div', { class: 'tray-asof', text: asof }) : null,
    ].concat(list.map(function (b, i) { return breachCard(b, 120 + i * 110, animate); }),
      list.length ? [] : [h('div', { class: 'card-sub', text: filed ? 'Nothing disclosed that day. A quiet night.' : 'Nothing reported yet today. Check back later.' })]));
    cell.appendChild(tray);
    if (opened) return cell;

    var flat = h('span', { class: 'flat' }, [
      h('span', { class: 'dash' }), h('span', { class: 'ribbon' }),
      h('span', { class: 'num', text: String(dom(day)) }),
      h('span', { class: 'tag', text: 'Ready!' }),
      asof ? h('span', { class: 'asof', text: asof }) : null,
      h('span', { class: 'say', text: 'Grab any corner and pull. Or just click.' }),
      h('span', { class: 'peel' }, ['PEEL', svg(ICONS.peel)]),
    ]);
    var flap = h('span', { class: 'flap' });
    var wrap = h('span', { class: 'flapwrap' }, [flap]);
    var door = h('button', {
      class: 'door', type: 'button', 'aria-label': 'Open door ' + dom(day) + ', today' + (asof ? '. ' + asof : ''),
      onpointerdown: onDown, onpointerenter: onEnter, onpointerleave: onLeave,
      onclick: function (e) { if (e.detail === 0) autoOpen(); }, // keyboard / assistive tech
    }, [flat, wrap]);
    cell.appendChild(door);
    peel = { door: door, flat: flat, wrap: wrap, flap: flap, cell: cell, day: day, C: null, P: null, W: 0, H: 0, op: 1, drag: null, raf: 0, finishing: false };
    return cell;
  }

  function burst(cell) {
    BITS.forEach(function (t, i) {
      var a = i / BITS.length * Math.PI * 2 + (i % 3) * 0.3, r = 150 + (i * 37) % 110;
      var bit = h('span', {
        class: 'bit', 'aria-hidden': 'true', text: t,
        style: 'animation-delay:' + (i % 5) * 25 + 'ms;font-size:' + (12 + (i * 7) % 12) + 'px;color:' + BIT_COLORS[i % 4] +
          ';transform:translate(calc(-50% + ' + (Math.cos(a) * r).toFixed(0) + 'px), calc(-50% + ' + (Math.sin(a) * r).toFixed(0) + 'px)) rotate(' + ((i * 47) % 70 - 35) + 'deg)',
      });
      cell.appendChild(bit);
    });
    setTimeout(function () { Array.prototype.forEach.call(cell.querySelectorAll('.bit'), function (n) { n.remove(); }); }, 1500);
  }

  /* ---------- grid + receipt ---------- */
  var grid = document.getElementById('grid');
  var receipt = document.getElementById('receipt');

  function renderGrid(opts) {
    opts = opts || {};
    peel = null;
    var byDay = {};
    ctx.doors.forEach(function (d) { byDay[dom(d.day)] = d; });
    // Today's door goes first and takes four places; decorations fill out the last row of six.
    var featured = ctx.doors.filter(function (d) { return d.state === 'featured'; })[0];
    var decor = Math.min(3, (6 - (ctx.doors.length + (featured ? 3 : 0)) % 6) % 6);
    var order = BASE.filter(function (x) { return typeof x === 'string' ? decor-- > 0 : byDay[x] && byDay[x] !== featured; });
    if (featured) order.unshift(dom(featured.day));
    var cells = order.map(function (k) {
      if (typeof k === 'string') return decorCell(k);
      var st = byDay[k].state, day = byDay[k].day;
      if (st === 'featured') return featuredCell(day, opts.animate);
      if (st === 'open') return openCell(day);
      if (st === 'missing') return missingCell(day);
      return lockedCell(day, st);
    });
    grid.replaceChildren.apply(grid, cells);
    if (opts.animate) {
      var f = document.getElementById('featured');
      Party.jingle();
      if (f && !reduceMotion) {
        var r = f.getBoundingClientRect();
        Party.particles(r.left + r.width / 2, r.top + r.height / 2);
        burst(f);
        grid.classList.add('shake'); setTimeout(function () { grid.classList.remove('shake'); }, 380);
      }
    }
  }

  // Paging back through earlier months. Nothing to page until January.
  var monthbar = document.getElementById('monthbar');
  function renderMonthbar() {
    var info = L.monthInfo(view, DATA.year), last = lastMonth();
    monthbar.hidden = !last;
    var arrow = function (step, text, say) {
      return h('button', { type: 'button', text: text, 'aria-label': say, disabled: view + step < 0 || view + step > last,
        onclick: function () { view += step; init(true); var b = monthbar.querySelector('[aria-label="' + say + '"]'); if (b && !b.disabled) b.focus(); } });
    };
    monthbar.replaceChildren(arrow(-1, '\u2039', 'Previous month'), h('h2', { text: info.name + ' ' + info.y }), arrow(1, '\u203a', 'Next month'));
  }

  function renderReceipt() {
    var list = sel ? DATA.days[sel] || [] : [];
    var sealedFeatured = sel && sel === ctx.latest && !isOpened(sel);
    var date = sel ? new Date(Date.UTC(DATA.year, 11, sel, 12)).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : L.monthInfo(view, DATA.year).name + ' ' + L.monthInfo(view, DATA.year).y;
    var body = [];
    if (!sel) body.push(h('div', { class: 'center muted', text: 'Nothing on the list yet.' }));
    else if (sealedFeatured) body.push(h('div', { class: 'center muted' }, ['Door ' + dom(sel) + ' is still wrapped.', h('br'), 'Peel it open to print the list.']));
    else {
      var worst = 0, total = 0;
      var lines = list.map(function (b, i) {
        worst = Math.max(worst, b.spice); total += b.records || 0;
        return h('div', { class: 'line rise', style: 'animation-delay:' + i * 90 + 'ms' }, [
          h('div', { class: 'row1' }, [h('span', { text: '1\u00d7' }), h('span', { class: 'org', text: b.org }), h('span', { text: L.formatRecords(b.records) })]),
          h('div', { class: 'row2', text: b.data }),
          h('div', { class: 'row3' }, [
            h('span', null, ['via ' + b.via, b.source ? ' \u00b7 ' : null, b.source ? h('a', { href: b.source, target: '_blank', rel: 'noopener noreferrer', text: 'source' }) : null]),
            h('span', { class: 'pips', role: 'img', 'aria-label': 'Severity ' + b.spice + ' of 5' }, pips(b.spice, '#C8283A', '#E2D9C6')),
          ]),
        ]);
      });
      body.push(h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, list.length ? lines : [h('div', { class: 'muted', text: published.indexOf(sel) >= 0 ? '0\u00d7 breaches. A quiet day. Too quiet?' : 'Nothing reported yet today.' })]));
      body.push(h('div', { class: 'dash-line' }));
      body.push(h('div', { class: 'totals' }, [
        h('div', null, [h('span', { text: 'Incidents' }), h('span', { text: String(list.length) })]),
        h('div', null, [h('span', { text: 'Naughty level' }), h('span', { text: worst + '/5' })]),
        h('div', { class: 'big' }, [h('span', { text: 'Records lost' }), h('span', { text: L.formatRecords(total) })]),
      ]));
    }
    var seed = (sel || 0) * 9301 + 49297, bars = [];
    for (var i = 0; i < 38; i++) { seed = (seed * 9301 + 49297) % 233280; bars.push(h('span', { style: 'width:' + (1 + Math.floor(seed / 233280 * 4)) + 'px' })); }
    var reset = sel && sel === ctx.latest && isOpened(sel)
      ? h('button', { class: 'reset', type: 'button', text: 'Re-wrap this door', onclick: function () { progress.opened = progress.opened.filter(function (d) { return d !== ctx.latest; }); saveProgress(); sel = defaultSel(); render(); } })
      : null;
    var paper = h('div', { class: 'paper' }, [
      h('div', null, [h('h2', { text: 'The Little Leak List' }), h('div', { class: 'date', style: 'margin-top:4px', text: 'Receipt \u00b7 ' + date })]),
      h('div', { class: 'dash-line' }),
    ].concat(body, [
      h('div', { class: 'dash-line' }),
      h('div', { class: 'tip' }, [h('b', { text: 'Elf tip: ' }), TIPS[(sel || 0) % TIPS.length]]),
      h('div', { class: 'bars', 'aria-hidden': 'true' }, bars),
      h('div', { class: 'thanks', text: 'Thanks for stopping by. Stay safe out there!' }),
      reset,
    ]));
    receipt.replaceChildren(h('div', { class: 'rod' }), paper, h('div', { class: 'zig', 'aria-hidden': 'true' }),
      h('div', { class: 'fine' }, ['Summaries are gathered automatically from news reports and can be wrong. Check the source link. ',
        h('a', { href: 'https://github.com/briggsyj/aussie-advent-of-breaches', style: 'color:inherit', text: 'About this project' }), '. Some data: ',
        h('a', { href: 'https://breachhelp.au/', style: 'color:inherit', text: 'Breach Help Australia' }), ' (CC BY 4.0).']));
  }

  function renderChip() {
    var chip = document.getElementById('chip');
    if (ctx.today < 1) chip.textContent = 'First door opens 1 December';
    else chip.textContent = 'Updated ' + new Date((DATA.updated || {})[ctx.latest] || DATA.builtAt).toLocaleString('en-AU', { timeZone: DATA.timezone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }

  function render(opts) { renderMonthbar(); renderGrid(opts); renderReceipt(); renderChip(); }

  // keepMonth: the visitor is paging; otherwise show the month we are in.
  function init(keepMonth) {
    var today = currentToday();
    if (!keepMonth) view = L.monthOf(today, DATA.year);
    ctx = L.computeDoors(today, published, view, DATA.year);
    sel = defaultSel();
    render();
  }

  /* ---------- boot ---------- */
  document.title = DATA.title;
  if (DATA.sample) document.getElementById('sample-badge').hidden = false;
  var lights = document.getElementById('lights'), lightCount = 0;
  function drawLights() {
    var n = Math.max(8, Math.min(40, Math.floor(window.innerWidth / 30)));
    if (n === lightCount) return;
    lightCount = n; lights.replaceChildren();
    for (var i = 0; i < n; i++) {
      var c = BULBS[i % 4];
      lights.appendChild(h('span', { class: 'bulb-w' }, [h('span', { class: 'bulb-cap' }), h('span', { class: 'bulb', style: 'background:' + c + ';box-shadow:0 0 12px 3px ' + c + '99;animation-delay:' + (i % 7) * 0.3 + 's' })]));
    }
  }
  drawLights();
  var soundBtn = document.getElementById('sound');
  function drawSound() {
    soundBtn.textContent = Party.isMuted() ? 'Jingles off' : 'Jingles on';
    soundBtn.setAttribute('aria-pressed', Party.isMuted() ? 'false' : 'true');
  }
  soundBtn.addEventListener('click', function () { Party.setMuted(!Party.isMuted()); drawSound(); });
  drawSound();
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(drawLights, 150); });
  init();
  // A tab left open overnight picks up the new day when it is looked at again.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && currentToday() !== ctx.today && !(peel && (peel.drag || peel.finishing))) init();
  });
})();
