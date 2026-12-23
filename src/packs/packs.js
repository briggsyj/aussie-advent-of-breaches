/* Breach Boosters: each day's breaches as a pack of cards.
   All breach text is untrusted: it is only ever inserted with textContent / createTextNode. */
(function () {
  'use strict';

  var L = window.AdventLogic, Party = window.AdventParty;
  var DATA = JSON.parse(document.getElementById('advent-data').textContent);
  var KEY = 'aussie-advent-packs:' + DATA.edition; // separate from the calendar's progress
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isLocal = ['localhost', '127.0.0.1'].indexOf(location.hostname) >= 0;
  var qs = new URLSearchParams(location.search);
  // Phones get the lighter effects: fewer particles and nothing that repaints every frame.
  var lite = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  if (lite) document.documentElement.classList.add('lite');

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
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function asOf(day) {
    var at = (DATA.updated || {})[day];
    return at ? 'As of ' + new Date(at).toLocaleTimeString('en-AU', { timeZone: DATA.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
  }

  /* ---------- progress: only card keys are stored, validated on the way in ---------- */
  function clean(o) {
    if (!o || o.v !== 1 || typeof o.days !== 'object' || !o.days) return null;
    var out = { v: 1, days: {} };
    Object.keys(o.days).forEach(function (d) {
      if (!(Number.isInteger(+d) && +d >= 1) || !Array.isArray(o.days[d])) return;
      out.days[d] = o.days[d].slice(0, 50).filter(Array.isArray).map(function (pack) {
        return pack.filter(function (k) { return typeof k === 'string' && k.length <= 160; }).slice(0, 40);
      });
    });
    return out;
  }
  function read() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return null; } }
  var state = read() || { v: 1, days: {} };
  var saving = true; // false once the browser refuses to store (private mode, quota)
  function write(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); saving = true; } catch (e) { saving = false; } }
  function packsOf(day) { return state.days[day] || []; }
  function pulled(day) { return [].concat.apply([], packsOf(day)); }
  function recordPack(day, keys) {
    var latest = (saving && read()) || state; // another tab may have ripped since we loaded
    var have = [].concat.apply([], latest.days[day] || []);
    var add = keys.filter(function (k) { return have.indexOf(k) < 0; });
    state = latest;
    if (!add.length) return;
    (state.days[day] = state.days[day] || []).push(add);
    write(state);
  }
  if (isLocal && qs.has('reset')) { state = { v: 1, days: {} }; write(state); }
  try {
    Object.keys(localStorage).forEach(function (k) { if (k.indexOf('aussie-advent-packs:') === 0 && k !== KEY) localStorage.removeItem(k); });
  } catch (e) { /* ignore */ }

  /* ---------- days and cards ---------- */
  function today() {
    if (isLocal && qs.has('today')) return +qs.get('today');
    return L.todayDoor(new Date(), DATA.timezone, DATA.year);
  }
  // Days you can have a pack for, newest first. Never a day that has not arrived.
  function days() {
    var t = today(), list = Object.keys(DATA.days).map(Number).filter(function (d) { return d <= t && DATA.days[d].length; });
    if (t >= 1 && list.indexOf(t) < 0) list.push(t);
    return list.sort(function (a, b) { return b - a; });
  }
  function fresh(day) { return L.unpulled(DATA.days[day] || [], pulled(day)); }
  function owned(day) {
    var have = pulled(day);
    return L.sortCards((DATA.days[day] || []).filter(function (b) { return have.indexOf(L.cardKey(b.org)) >= 0; }));
  }

  function label(day) { return L.dayLabel(day, DATA.year, today()); }

  var sel = 0, mode = 'home', cards = [], idx = 0, pack = null, flipped = {}, messyRip = null;
  function homeDay() {
    var t = today(), list = days();
    if (t >= 1) return t;
    return list[0] || 0;
  }

  /* ---------- particles and stars ---------- */
  var fx = document.getElementById('fx'), fxg = fx.getContext('2d'), bits = [], fxRaf = 0, fxLast = 0;
  var QUIPS = ['Yawn. Your email again.', 'Ooh, spicy.', 'Yikes. Big yikes.', 'HOLY. FLAMING. SERVERS.'];
  var TIERS = [
    ['#E9EEF2', '#B8C4CC', '#FFFFFF'],
    ['#8EF0BE', '#3FBF86', '#FFF4DC'],
    ['#FFE08A', '#F2B431', '#FFF8E1'],
    ['#FF7A59', '#FF4F9A', '#FFD166', '#9BE0FF'],
  ];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function emit(x, y, n, o) {
    if (reduceMotion) return;
    if (lite) n = Math.ceil(n * 0.4);
    for (var i = 0; i < n; i++) {
      var a = o.angle != null ? o.angle + rnd(-o.spread, o.spread) : rnd(0, Math.PI * 2), v = rnd(o.speed * 0.25, o.speed);
      bits.push({
        x: x + rnd(-1, 1) * (o.wide || 0), y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav: o.grav == null ? 420 : o.grav,
        life: 0, max: rnd(o.life * 0.5, o.life), size: rnd(o.size * 0.4, o.size), color: o.colors[(Math.random() * o.colors.length) | 0],
        shape: o.shapes[(Math.random() * o.shapes.length) | 0], rot: rnd(0, 6), spin: rnd(-7, 7),
      });
    }
    var most = lite ? 220 : 700;
    if (bits.length > most) bits.splice(0, bits.length - most);
    if (!fxRaf) { fxLast = 0; fxRaf = requestAnimationFrame(fxFrame); }
  }
  function fxFrame(now) {
    var dt = fxLast ? Math.min(0.05, (now - fxLast) / 1000) : 0.016;
    fxLast = now;
    var W = innerWidth, H = innerHeight, dpr = lite ? 1 : Math.min(2, devicePixelRatio || 1);
    if (fx.width !== Math.round(W * dpr) || fx.height !== Math.round(H * dpr)) { fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr); }
    fxg.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxg.clearRect(0, 0, W, H);
    bits = bits.filter(function (p) {
      p.life += dt;
      if (p.life >= p.max) return false;
      p.vy += p.grav * dt; p.vx *= Math.exp(-dt * 1.1); p.vy *= Math.exp(-dt * 1.1);
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
      var fade = Math.min(1, (p.max - p.life) / (p.max * 0.35)), s = p.size;
      fxg.save(); fxg.globalAlpha = fade; fxg.translate(p.x, p.y); fxg.rotate(p.rot);
      fxg.fillStyle = p.color; fxg.strokeStyle = p.color;
      if (p.shape === 'star' || p.shape === 'spark') {
        var pts = p.shape === 'star' ? 5 : 4, inner = p.shape === 'star' ? 0.45 : 0.18;
        fxg.beginPath();
        for (var i = 0; i < pts * 2; i++) { var a = i * Math.PI / pts, r = i % 2 ? s * inner : s; fxg.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        fxg.closePath(); fxg.fill();
      } else if (p.shape === 'foil') {
        fxg.scale(1, Math.abs(Math.sin(p.life * 9 + p.rot)) + 0.15);
        fxg.fillRect(-s * 0.6, -s * 0.35, s * 1.2, s * 0.7);
      } else {
        fxg.beginPath(); fxg.arc(0, 0, s * 0.3, 0, 7); fxg.fill();
      }
      fxg.restore();
      return true;
    });
    fxRaf = bits.length ? requestAnimationFrame(fxFrame) : 0;
    if (!fxRaf) fxg.clearRect(0, 0, W, H);
  }
  var flashEl = document.getElementById('flash');
  function flash(color) {
    if (reduceMotion) return;
    flashEl.style.background = 'radial-gradient(circle at 50% 50%, ' + color + ', rgba(255,255,255,0) 70%)';
    flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go');
  }
  function shake(el) { if (reduceMotion) return; el.classList.remove('quake'); void el.offsetWidth; el.classList.add('quake'); }

  /* ---------- cards ---------- */
  var ICONS = {
    health: '<path d="M32 54S8 40 8 23a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 17-24 31-24 31Z"/><path d="M14 31h10l5-9 7 17 5-8h9" fill="none" stroke="#2a1a10" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>',
    id: '<rect x="6" y="13" width="52" height="38" rx="5"/><circle cx="21" cy="28" r="6" fill="#2a1a10"/><path d="M11 45c2-11 18-11 20 0Z" fill="#2a1a10"/><path d="M37 25h15M37 32h15M37 39h9" stroke="#2a1a10" stroke-width="3.5" stroke-linecap="round"/>',
    bank: '<rect x="6" y="14" width="52" height="36" rx="5"/><path d="M6 23h52" stroke="#2a1a10" stroke-width="7"/><rect x="12" y="35" width="11" height="8" rx="2" fill="#2a1a10"/><path d="M29 40h22" stroke="#2a1a10" stroke-width="3.5" stroke-linecap="round"/>',
    key: '<circle cx="22" cy="32" r="14"/><path d="M34 27h24v10h-6v8h-8v-8H34Z"/><circle cx="18" cy="32" r="4.5" fill="#2a1a10"/>',
    mail: '<rect x="7" y="15" width="50" height="34" rx="5"/><path d="m10 20 22 17 22-17" fill="none" stroke="#2a1a10" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>',
    lock: '<path d="M20 29V19a12 12 0 0 1 23-5" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><rect x="14" y="29" width="36" height="28" rx="5"/><circle cx="32" cy="41" r="4.5" fill="#2a1a10"/><path d="M32 42v8" stroke="#2a1a10" stroke-width="4" stroke-linecap="round"/>',
  };
  // What kind of data it was decides the card's element.
  var KINDS = {
    health: ['Vital', 'Not the check-up anyone wanted.'],
    id: ['Identity', 'New face, who dis?'],
    bank: ['Coin', 'Check your statements. Twice.'],
    key: ['Key', 'hunter2 has left the chat.'],
    mail: ['Contact', 'Your inbox is about to get spicy.'],
    lock: ['Mystery', 'Something got out. Details pending.'],
  };
  var SHOUT = ['meh', 'oof!', 'YIKES!', 'DOOM!!']; // stamped on the art, by rarity
  function kindOf(b) {
    var t = (b.data + ' ' + b.via + ' ' + b.org).toLowerCase();
    return /health|medical|patient|medicare|ndis|aged.care|hospital|patholog/.test(t) ? 'health'
      : /passport|licen[cs]e|\bid\b|id doc|identity|birth date|social security/.test(t) ? 'id'
        : /bank|payment|card|financ|payroll|loan/.test(t) ? 'bank'
          : /password|log.?in|credential|token/.test(t) ? 'key'
            : /email|name|phone|contact|address/.test(t) ? 'mail' : 'lock';
  }
  function emblem(b) { return svg('<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">' + ICONS[kindOf(b)] + '</svg>'); }
  // A photo or logo identifying the organisation, if we have one.
  function artFor(b) { return (DATA.art || {})[L.cardKey(b.org.replace(/\(.*?\)/g, ''))]; }
  function picture(b) {
    var a = artFor(b);
    if (!a) return emblem(b);
    var img = h('img', { class: 'fit-' + a.fit, src: '../art/' + a.file, alt: a.fit === 'contain' ? b.org + ' logo' : b.org, loading: 'lazy', draggable: 'false' });
    var frame = h('span', { class: 'frame fit-' + a.fit }, [img]);
    img.addEventListener('error', function () { frame.replaceWith(emblem(b)); });
    return frame;
  }
  function gems(rarity) {
    var out = [];
    for (var i = 0; i <= rarity; i++) out.push(h('i'));
    return h('span', { class: 'gems', 'aria-hidden': 'true' }, out);
  }
  function pad(n) { return ('00' + n).slice(-3); }
  // Rare and up: a burst foil built out of the card's own picture, repeated in rings around it.
  function burst(b) {
    var a = artFor(b), groups = [];
    [[10, 37, 17, 0, 'near'], [8, 57, 24, 22, 'far']].forEach(function (ring) {
      var copies = [];
      for (var k = 0; k < ring[0]; k++) {
        var turn = ring[3] + k * 360 / ring[0];
        var spot = h('span', { style: 'width:' + ring[2] + 'cqw;height:' + ring[2] + 'cqw;margin:' + (-ring[2] / 2) + 'cqw;transform:rotate(' + turn + 'deg) translateY(-' + ring[1] + 'cqw)' + (a ? ';background-image:url("../art/' + a.file + '")' : '') }, a ? [] : [emblem(b)]);
        copies.push(spot);
      }
      groups.push(h('span', { class: ring[4] }, copies));
    });
    return h('span', { class: 'burst', 'aria-hidden': 'true' }, [h('span', { class: 'burst-rays' }), h('span', { class: 'burst-art' }, groups)]);
  }
  // Borderless cards sit on a blurred copy of their picture. It is shrunk to a few pixels once and
  // stretched back up: a CSS blur filter would be redone every time the card moved.
  var soft = {};
  function backdrop(a) {
    var el = h('span', { class: 'backdrop', 'aria-hidden': 'true' }), url = '../art/' + a.file;
    function apply(data) { el.style.backgroundImage = 'url("' + data + '")'; }
    if (soft[url]) { apply(soft[url]); return el; }
    var img = new Image();
    img.onload = function () {
      var small = document.createElement('canvas'), big = document.createElement('canvas');
      small.width = small.height = 12; big.width = big.height = 96;
      try {
        small.getContext('2d').drawImage(img, 0, 0, 12, 12);
        big.getContext('2d').drawImage(small, 0, 0, 96, 96);
        apply(soft[url] = big.toDataURL());
      } catch (e) { /* the colour behind will do */ }
    };
    img.src = url;
    return el;
  }
  // Mythic foil is rainbow with the company's own colours running through it, at its own angle.
  // No usable colour in the picture: the name picks a pair, so no two foils look quite alike.
  function tint(face, b) {
    var seed = L.cardKey(b.org).split('').reduce(function (n, c) { return (n * 31 + c.charCodeAt(0)) >>> 0; }, 7);
    function wear(hues) {
      var one = hues.length ? hues[0] : seed % 360, two = hues.length > 1 ? hues[1] : (one + 40) % 360;
      face.style.setProperty('--k1', 'hsl(' + one + ',92%,45%)');
      face.style.setProperty('--k2', 'hsl(' + two + ',95%,62%)');
    }
    face.style.setProperty('--angle', (95 + seed % 45) + 'deg');
    wear([]);
    var a = artFor(b);
    if (!a) return;
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'), g;
      c.width = c.height = 32;
      try {
        g = c.getContext('2d');
        g.drawImage(img, 0, 0, 32, 32);
        var hues = L.brandHues(g.getImageData(0, 0, 32, 32).data);
        if (hues.length) wear(hues);
      } catch (e) { /* keep the named pair */ }
    };
    img.src = '../art/' + a.file;
  }
  function cardFace(b, i, n, day) {
    var r = L.rarityOf(b.spice), name = L.RARITIES[r], kind = KINDS[kindOf(b)], a = artFor(b);
    var face = h('div', { class: 'face front ' + name + (r ? ' full' : '') + (a ? ' has-art art-' + a.fit : '') }, [
      h('div', { class: 'c-inner' }, [
        h('div', { class: 'c-top' }, [
          h('span', { class: 'c-seal', 'aria-hidden': 'true' }, [emblem(b)]),
          h('div', { class: 'c-name' }, [h('small', { text: kind[0] + ' leak' }), h('h3', { class: b.org.length > 34 ? 'longer' : b.org.length > 20 ? 'long' : null, text: b.org })]),
          h('div', { class: 'c-power' }, [h('b', { text: b.records === null ? '???' : L.formatRecords(b.records) }), h('small', { text: 'records' })]),
        ]),
        h('div', { class: 'c-art' }, [
          // borderless cards take their background from the picture itself
          r && a ? backdrop(a) : null,
          h('span', { class: 'rays', 'aria-hidden': 'true' }),
          r >= 2 ? burst(b) : null,
          picture(b),
          h('span', { class: 'c-vert', 'aria-hidden': 'true', text: 'DATA LEAK' }),
          h('span', { class: 'c-rank', 'aria-hidden': 'true', text: SHOUT[r] }),
          a ? h('a', { class: 'c-credit', href: a.page, target: '_blank', rel: 'noopener noreferrer', text: a.credit + ' \u00b7 ' + a.license }) : null,
        ]),
        h('div', { class: 'c-type' }, [h('span', { class: 'c-stars', role: 'img', 'aria-label': 'Severity ' + b.spice + ' of 5' }, ['\u2605\u2605\u2605\u2605\u2605'.slice(0, b.spice), h('i', { text: '\u2605\u2605\u2605\u2605\u2605'.slice(b.spice) })]), h('span', { text: name })]),
        h('div', { class: 'c-body' }, [
          h('p', { class: 'c-move' }, [h('span', { class: 'c-cost', 'aria-hidden': 'true' }, [emblem(b)]), h('b', { text: b.via })]),
          h('p', { class: 'c-data', text: b.data }),
          h('p', { class: 'c-flavor', text: b.flavor || kind[1] }),
        ]),
        h('div', { class: 'c-foot' }, [
          h('span', { text: 'SET ' + day + ' \u00b7 ' + pad(i + 1) + '/' + pad(n) }),
          h('span', { class: 'c-code', text: ['C', 'U', 'R', 'M'][r] }),
          b.source ? h('a', { href: b.source, target: '_blank', rel: 'noopener noreferrer', text: 'source' }) : h('span'),
        ]),
      ]),
      h('span', { class: 'holo', 'aria-hidden': 'true' }),
      r >= 2 ? h('span', { class: 'sparkle', 'aria-hidden': 'true' }) : null,
      h('span', { class: 'glint', 'aria-hidden': 'true' }),
      h('span', { class: 'glare', 'aria-hidden': 'true' }),
    ]);
    if (r === 3) tint(face, b);
    return face;
  }
  function cardBack() {
    return h('div', { class: 'face back', 'aria-hidden': 'true' }, [h('span', { class: 'b-ring' }, [h('b', { text: 'God help us' })]),
      h('span', { class: 'holo', 'aria-hidden': 'true' }), h('span', { class: 'glint', 'aria-hidden': 'true' })]);
  }

  /* ---------- views ---------- */
  var stage = document.getElementById('stage');
  var head = document.getElementById('stage-head');
  var shelf = document.getElementById('shelf');
  var banner = document.getElementById('banner');

  function stop() { if (pack) { pack.destroy(); pack = null; } }
  function button(text, onclick, cls, extra) {
    var p = { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', text: text, onclick: onclick };
    for (var k in extra || {}) p[k] = extra[k];
    return h('button', p);
  }
  function title(main, sub) {
    head.replaceChildren.apply(head, [h('h2', { text: main }), sub ? h('p', { class: 'sub', text: sub }) : null].filter(Boolean));
  }

  // The pack and the cards share one spot on screen, placed so the card buttons fit beneath it.
  // So ripping, "Next pack" and picking a day never shift what you are looking at.
  var BELOW = 190; // dots, caption, hint and buttons under a card
  function land() {
    var play = stage.querySelector('.pack-wrap, .deck, .flat-pack');
    if (!play) return;
    var view = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    var r = play.getBoundingClientRect(), card = r.height - (play.classList.contains('pack-wrap') ? 16 : 0);
    var want = Math.max(8, (view - card - BELOW) / 2) + card / 2;
    window.scrollBy({ top: r.top + r.height / 2 - want, behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  function showSealed() {
    var day = sel, list = fresh(day), before = packsOf(day).length;
    if (!list.length) return show('home');
    var isToday = day === today(), when = asOf(day);
    title(label(day) + (before ? ' \u00b7 round ' + (before + 1) : isToday ? ' \u00b7 fresh drop' : ' \u00b7 day-old leaks'),
      (before ? 'THEY DID IT AGAIN \u00b7 ' : '') + plural(list.length, before ? 'new card' : 'card') + (when ? ' \u00b7 ' + when : ''));
    var canvas = h('canvas', { class: 'pack-canvas', role: 'button', tabindex: '0', 'aria-label': 'Sealed booster pack for ' + label(day) + '. Swipe across it to tear it open, or press Enter.' });
    var opening = false, lastBit = 0;
    var keys = list.map(function (b) { return L.cardKey(b.org); });
    function reveal() {
      recordPack(day, keys);
      if (!opening) messyRip = null;
      cards = list; idx = 0; flipped = {};
      show('reveal');
      land();
    }
    // no button: you tear it. Enter or Space does it for keyboard users.
    canvas.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); Party.unlock(); swipe.remove();
      if (reduceMotion || !pack) return reveal();
      pack.rip();
    });
    var swipe = h('div', { class: 'swipe', 'aria-hidden': 'true' }, [
      h('div', { class: 'swipe-line' }, [h('i'), svg('<svg viewBox="0 0 60 68"><path d="M26 4c4 0 6 3 6 6v20l15 3c5 1 8 5 7 10l-3 15c-1 4-4 6-8 6H27c-3 0-5-1-7-4L8 44c-3-4 2-9 6-6l6 5V10c0-3 2-6 6-6Z" fill="#fff" stroke="#0D0A26" stroke-width="4" stroke-linejoin="round"/></svg>')]),
      h('span', { text: 'Swipe to tear' }),
    ]);
    var others = before ? button('Ogle my ' + plural(owned(day).length, 'card'), function () { show('spread'); }, 'quiet') : null;
    var wrap = h('div', { class: 'pack-wrap' }, [canvas, swipe]);
    stage.replaceChildren(
      wrap,
      h('p', { class: 'hint', text: 'Swipe along the dotted line, or slash it any way you like.' }),
      h('div', { class: 'row' }, [others]));
    stop();
    pack = window.Pack3D && window.Pack3D.create(canvas, {
      input: wrap, skin: before, title: label(day).toUpperCase(), day: day, cards: list.length, bonus: before > 0, asof: when,
    }, {
      grab: function () { Party.unlock(); swipe.remove(); },
      tap: function () { Party.unlock(); Party.toot(); },
      tear: function (cover, x, y, messy) {
        var now = performance.now();
        if (now - lastBit < 34) return;
        lastBit = now;
        Party.rip(cover);
        emit(x, y, messy ? 11 : 7, { colors: TIERS[messy ? 3 : 2], shapes: messy ? ['foil', 'foil', 'spark', 'star'] : ['spark', 'star', 'foil', 'dot'], speed: messy ? 460 : 340, life: 0.9, size: messy ? 12 : 9 });
      },
      burst: function (ripped) {
        opening = true;
        messyRip = ripped.messy;
        recordPack(day, keys); // saved as soon as the pack is open, so a reload cannot re-rip it
        Party.unlock(); Party.fanfare(ripped.messy);
        flash(ripped.messy ? 'rgba(255,120,110,.85)' : 'rgba(255,226,150,.85)');
        shake(stage);
        if (navigator.vibrate) navigator.vibrate(ripped.messy ? [40, 30, 90] : 50);
        ripped.points.forEach(function (at) {
          emit(at.x, at.y, ripped.messy ? 12 : 8, { colors: TIERS[ripped.messy ? 3 : 2], shapes: ['foil', 'foil', 'spark'], speed: ripped.messy ? 640 : 420, life: 1.4, size: ripped.messy ? 17 : 11 });
        });
        emit(ripped.centreX, ripped.y, 150, { colors: ['#FFD60A', '#FF3B6B', '#35E0FF', '#FFF9EC', '#B48CFF'], shapes: ['star', 'star', 'spark', 'foil', 'dot'], speed: 900, life: 1.9, size: 15, wide: ripped.width / 2 });
      },
      opened: reveal,
      lost: function () { if (!opening) { stop(); swipe.remove(); canvas.replaceWith(flatPack(day, list.length, reveal)); } },
    });
    if (!pack) { swipe.remove(); canvas.replaceWith(flatPack(day, list.length, reveal)); }
  }
  // Without WebGL there is nothing to tear, so the flat pack opens on a tap or swipe (or Enter).
  function flatPack(day, n, open) {
    var from = null, done = false;
    var once = function () { if (done) return; done = true; Party.unlock(); open(); };
    return h('button', {
      class: 'flat-pack', type: 'button', 'aria-label': 'Open the booster pack',
      onclick: once,
      onpointerdown: function (e) { from = e.clientX; },
      onpointerup: function (e) { if (from !== null && Math.abs(e.clientX - from) > 60) once(); from = null; },
    }, [h('b', { text: 'BREACH BOOSTER' }), h('span', { text: label(day).toUpperCase() }), h('span', { text: plural(n, 'card') }), h('span', { text: 'Tap to tear' })]);
  }

  var slots = [], dots = [], caption, prevBtn, nextBtn, deck;
  function showReveal() {
    var day = sel, n = cards.length;
    title(label(day), (messyRip === null ? '' : messyRip ? 'Absolute savage. ' : 'Surgical. ') + 'Mid first, cursed last.');
    slots = cards.map(function (b, i) {
      var r = L.rarityOf(b.spice);
      return h('div', { class: 'slot ' + L.RARITIES[r] }, [
        h('span', { class: 'aura', 'aria-hidden': 'true' }),
        h('div', { class: 'tilt' }, [h('div', { class: 'flipper' }, [cardFace(b, i, n, day), cardBack()])]),
      ]);
    });
    deck = h('div', { class: 'deck' }, slots.slice());
    dots = cards.map(function (b, i) {
      return h('button', { class: 'dot ' + L.RARITIES[L.rarityOf(b.spice)], type: 'button', 'aria-label': 'Card ' + (i + 1) + ' of ' + n, onclick: function () { Party.unlock(); go(i); } });
    });
    caption = h('p', { class: 'caption', role: 'status', 'aria-live': 'polite' });
    prevBtn = button('Back', function () { Party.unlock(); go(idx - 1); }, 'quiet');
    nextBtn = button('Next hit', function () {
      Party.unlock();
      if (idx < cards.length - 1) return go(idx + 1);
      var after = nextPack();
      if (after) after.open(); else show('spread');
    }, 'primary');
    stage.replaceChildren(deck, h('div', { class: 'dots' }, dots), caption, h('p', { class: 'hint', text: 'Flick to change card. Drag slowly to spin it.' }), h('div', { class: 'row' }, [prevBtn, nextBtn]));
    bindDeck(deck);
    layout();
    // let the face-down stack land before the first card turns over
    setTimeout(function () { if (mode === 'reveal' && deck.isConnected) go(idx, true); }, reduceMotion ? 0 : 420);
  }
  // Where to go after the last card: newly added leaks first, then the next unripped day back.
  function nextPack() {
    var more = fresh(sel).length;
    if (more) return { text: 'Rip ' + more + ' new', open: function () { show('sealed'); land(); } };
    var waiting = days().filter(function (d) { return d !== sel && fresh(d).length; });
    var day = waiting.filter(function (d) { return d < sel; })[0] || waiting[0];
    if (!day) return null;
    return { text: 'Next pack: ' + label(day), open: function () { sel = day; show('home'); land(); } };
  }
  function layout() {
    slots.forEach(function (s, i) {
      var d = i - idx;
      if (d !== 0) straighten(s);
      s.classList.toggle('gone', d < 0);
      s.classList.toggle('current', d === 0);
      s.classList.toggle('waiting', d > 0);
      s.classList.toggle('up', !!flipped[i]);
      s.style.setProperty('--d', Math.max(0, Math.min(d, 4)));
      s.style.zIndex = d < 0 ? 200 + d : 100 - d; // leaving cards fly off over the top, as returning ones arrive
      s.setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
      s.inert = d !== 0;
    });
    dots.forEach(function (el, i) { el.classList.toggle('on', i === idx); el.classList.toggle('seen', !!flipped[i]); });
    prevBtn.disabled = idx === 0;
    var after = idx >= cards.length - 1 && nextPack();
    nextBtn.textContent = idx < cards.length - 1 ? 'Next hit' : after ? after.text : 'See the whole set';
  }
  function go(i, first) {
    if (i < 0 || i >= cards.length) return;
    var isNew = !flipped[i];
    idx = i; flipped[i] = true;
    layout();
    var b = cards[i], r = L.rarityOf(b.spice), name = L.RARITIES[r];
    caption.textContent = (i + 1) + '/' + cards.length + ' \u00b7 ' + name.toUpperCase() + ' \u00b7 ' + QUIPS[r];
    caption.className = 'caption ' + name;
    if (!isNew && !first) return Party.flip();
    Party.flip(); Party.reveal(r);
    setTimeout(function () {
      if (mode !== 'reveal' || idx !== i || !deck.isConnected) return;
      var box = deck.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
      emit(x, y, [16, 34, 70, 140][r], { colors: TIERS[r], shapes: r ? ['star', 'spark', 'dot'] : ['spark', 'dot'], speed: [260, 420, 640, 860][r], life: [0.8, 1.1, 1.5, 2.1][r], size: [7, 10, 13, 17][r], grav: 260 });
      if (r >= 2) flash(r === 3 ? 'rgba(255,110,120,.75)' : 'rgba(255,214,110,.6)');
      if (r === 3) {
        shake(stage);
        setTimeout(function () { emit(x, y - 80, 90, { colors: TIERS[3], shapes: ['star'], speed: 520, life: 2.2, size: 18, grav: 300, wide: 180 }); }, 260);
      }
    }, reduceMotion ? 0 : 240);
  }
  // How a card is held is a quaternion, so it can be spun any way up, back and all.
  var FRONT = [1, 0, 0, 0], BACK = [0, 0, 1, 0];
  function times(a, b) {
    return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  }
  function unit(q) { var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map(function (v) { return v / l; }); }
  function turn(x, y, deg) { var a = deg * Math.PI / 360, s = Math.sin(a); return [Math.cos(a), x * s, y * s, 0]; }
  function clamp(v, max) { return Math.max(-max, Math.min(max, v)); }
  // tx, ty (-1..1) say where the light is; tilt how far from flat. They drive the foil.
  function shine(s, tx, ty) {
    var key = tx.toFixed(2) + ',' + ty.toFixed(2);
    if (s.lit === key) return; // restyling the card is not free: only when the light has moved
    s.lit = key;
    var v = { '--tx': tx.toFixed(2), '--ty': ty.toFixed(2), '--tilt': Math.min(1, Math.hypot(tx, ty)).toFixed(2) };
    for (var k in v) s.style.setProperty(k, v[k]);
  }
  function hold(s, q) {
    var w = q[0], x = q[1], y = q[2], z = q[3];
    var m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
    s.querySelector('.tilt').style.transform = 'perspective(720px) matrix3d(' + m.map(function (n) { return n.toFixed(5); }).join(',') + ')';
    s.classList.toggle('reversed', m[10] < 0);
    shine(s, clamp(m[8] * 1.5, 1), clamp(m[9] * 1.7, 1));
  }
  function straighten(s) {
    s.querySelector('.tilt').style.transform = '';
    s.classList.remove('reversed');
    ['--tx', '--ty', '--tilt'].forEach(function (k) { s.style.removeProperty(k); });
    s.lit = null;
    s.straightened = true;
  }
  // A quick sideways flick goes forward or back a card; a slower drag spins it any way, then it
  // coasts and settles face or back up. A tap turns to the next one.
  var FLICK_MS = 320;
  function bindDeck(el) {
    var on = null, q = FRONT, start = null, spin = [0, 0], raf = 0, painting = 0, latest = null, width = 300, dragged = false;
    function card() {
      var s = slots[idx];
      if (s && (s !== on || s.straightened)) { on = s; s.straightened = false; q = FRONT; stop(); }
      return s;
    }
    function stop() { cancelAnimationFrame(raf); cancelAnimationFrame(painting); raf = painting = 0; }
    // pointer events can outpace the screen: draw once per frame
    function draw(s, pose) {
      latest = [s, pose];
      if (!painting) painting = requestAnimationFrame(function () { painting = 0; if (latest[0] === slots[idx] && el.isConnected) hold(latest[0], latest[1]); });
    }
    function backUp() { return 1 - 2 * (q[1] * q[1] + q[2] * q[2]) < 0; }
    // rotate about the screen's axes, so the card always follows the finger
    function nudge(dx, dy) { var k = 200 / width; q = unit(times(times(turn(1, 0, -dy * k), turn(0, 1, dx * k)), q)); }
    function settle(target) {
      stop();
      var s = card(); if (!s) return;
      if (reduceMotion) { q = target || (backUp() ? BACK : FRONT); return hold(s, q); }
      (function step() {
        if (slots[idx] !== s || !el.isConnected) return (raf = 0);
        if (!target && Math.hypot(spin[0], spin[1]) > 2.5) { // coasting
          nudge(spin[0], spin[1]); spin = [spin[0] * 0.93, spin[1] * 0.93];
        } else {
          if (!target) target = backUp() ? BACK : FRONT;
          var dot = q[0] * target[0] + q[1] * target[1] + q[2] * target[2] + q[3] * target[3], sign = dot < 0 ? -1 : 1;
          if (Math.abs(dot) > 0.99995) { q = target; hold(s, q); return (raf = 0); }
          q = unit(q.map(function (v, i) { return v + (target[i] * sign - v) * 0.14; }));
        }
        hold(s, q);
        raf = requestAnimationFrame(step);
      })();
    }
    // a swipe that began on a link must not follow it
    el.addEventListener('click', function (e) { if (dragged) { e.preventDefault(); dragged = false; } }, true);
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
    el.addEventListener('pointerdown', function (e) {
      Party.unlock();
      if (start || e.button > 0) return; // one finger at a time
      card(); stop(); spin = [0, 0]; width = el.clientWidth || 300; dragged = false;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, from: 0, at: e.timeStamp, moved: false, link: !!(e.target.closest && e.target.closest('a')) };
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', function (e) {
      if (start && e.pointerId !== start.id) return;
      var s = card(); if (!s) return;
      if (start) {
        if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
        if (!start.moved) {
          start.moved = true; start.from = e.timeStamp;
          // captured only once it is a drag, so that a plain tap on a link still opens it
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
        }
        var dx = e.clientX - start.lx, dy = e.clientY - start.ly;
        start.lx = e.clientX; start.ly = e.clientY; start.at = e.timeStamp;
        // it may yet turn out to be a flick, so ease into the spin; up-and-down never is one
        var upright = Math.abs(e.clientY - start.y) > Math.abs(e.clientX - start.x) * 1.3;
        var gain = upright ? 1 : Math.min(1, 0.25 + Math.max(0, e.timeStamp - start.from - 120) / 200 * 0.75);
        nudge(dx * gain, dy * gain); spin = [clamp(dx, 45) * gain, clamp(dy, 45) * gain];
        draw(s, q);
      } else if (e.pointerType === 'mouse' && !raf && !reduceMotion) { // hovering: a little lean toward the light
        var r = el.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width * 2 - 1, 1), y = clamp((e.clientY - r.top) / r.height * 2 - 1, 1);
        draw(s, unit(times(times(turn(1, 0, -y * 13), turn(0, 1, x * 16)), q)));
      }
    });
    el.addEventListener('pointerup', function (e) {
      if (!start || e.pointerId !== start.id) return;
      var was = start; start = null; el.classList.remove('dragging');
      var dx = e.clientX - was.x, dy = e.clientY - was.y;
      if (Math.hypot(dx, dy) >= 8) {
        dragged = true;
        var quick = e.timeStamp - (was.from || was.at) < FLICK_MS;
        if (quick && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          var to = idx + (dx < 0 ? 1 : -1);
          spin = [0, 0];
          if (to >= 0 && to < cards.length) { stop(); return go(to); }
          return settle(); // nothing that way
        }
        if (e.timeStamp - was.at > 90) spin = [0, 0]; // stopped before letting go
        return settle();
      }
      if (was.link) return;
      if (Math.abs(q[0]) < 0.99) return settle(FRONT); // turned over or askew: face it again first
      if (idx < cards.length - 1) go(idx + 1); else show('spread');
    });
    el.addEventListener('pointercancel', function (e) { if (start && e.pointerId === start.id) { start = null; el.classList.remove('dragging'); settle(); } });
    el.addEventListener('pointerleave', function () { if (!start && !raf && slots[idx] === on && on && !on.straightened) draw(on, q); });
  }
  document.addEventListener('keydown', function (e) {
    if (mode !== 'reveal' || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    Party.unlock(); go(idx + (e.key === 'ArrowRight' ? 1 : -1));
  });

  function showSpread() {
    var day = sel, list = owned(day);
    if (!list.length) return show('home');
    title(label(day) + ': the damage', plural(list.length, 'card') + ', mid to cursed' + (asOf(day) ? ' \u00b7 ' + asOf(day) : ''));
    var grid = h('ul', { class: 'spread' }, list.map(function (b, i) {
      var r = L.rarityOf(b.spice);
      return h('li', {}, [h('button', {
        class: 'mini ' + L.RARITIES[r], type: 'button', style: 'animation-delay:' + i * 60 + 'ms',
        'aria-label': L.RARITIES[r] + ': ' + b.org,
        onclick: function () { Party.unlock(); messyRip = null; cards = list; idx = i; flipped = {}; list.forEach(function (x, j) { flipped[j] = true; }); show('reveal'); land(); },
      }, [gems(r), h('span', { class: 'mini-art' }, [picture(b)]), h('b', { text: b.org }), h('small', { text: L.RARITIES[r] })])]);
    }));
    var after = nextPack();
    stage.replaceChildren(grid, h('div', { class: 'row' }, [after ? button(after.text, function () { Party.unlock(); after.open(); }, 'primary') : null]));
  }

  function showEmpty() {
    var other = days().filter(function (d) { return d !== sel && fresh(d).length; })[0];
    var t = today();
    title(sel ? label(sel) : 'Breach Boosters',
      t < 1 ? 'First pack drops 1 December. Hide your passwords.' : sel === t ? 'Nobody\u2019s been popped yet today. Suspicious. Check back.' : 'Nothing to rip here, champ.');
    stage.replaceChildren(
      h('div', { class: 'flat-pack empty' }, [h('b', { text: 'BREACH BOOSTER' }), h('span', { text: 'Hackers on smoko' })]),
      h('div', { class: 'row' }, [other ? button('Rip ' + label(other) + ' instead', function () { sel = other; show('sealed'); }, 'primary') : null]));
  }

  // The day picker: one month as a real calendar, so every pack sits where you expect its date.
  var shelfMonth = 0, shelfFor = null;
  function renderShelf() {
    var t = today(), last = L.monthOf(t, DATA.year);
    if (sel !== shelfFor) { shelfFor = sel; shelfMonth = L.monthOf(sel, DATA.year); } // follow the pack in hand
    var info = L.monthInfo(shelfMonth, DATA.year);
    var lead = (new Date(Date.UTC(info.y, info.m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
    var cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (w) { return h('span', { class: 'wd', 'aria-hidden': 'true', text: w }); });
    for (var i = 0; i < lead; i++) cells.push(h('span'));
    for (var d = info.first; d < info.first + info.count; d++) cells.push(dayCell(d, t));
    var arrow = function (step, text, say) {
      if (!last) return null; // nothing to page until January
      return button(text, function () {
        shelfMonth += step; renderShelf(); renderChip();
        var b = shelf.querySelector('[aria-label="' + say + '"]');
        if (b && !b.disabled) b.focus({ preventScroll: true });
      }, 'turn', { 'aria-label': say, disabled: shelfMonth + step < 0 || shelfMonth + step > last });
    };
    shelf.replaceChildren(
      h('h2', { text: 'Pick a pack' }),
      h('div', { class: 'month-bar' }, [arrow(-1, '\u2039', 'Previous month'), h('h3', { text: info.name + ' ' + info.y }), arrow(1, '\u203a', 'Next month')]),
      h('p', { class: 'chip', id: 'chip' }),
      h('div', { class: 'month' }, cells),
      h('p', { class: 'key' }, [['ready', 'to rip'], ['done', 'opened'], ['quiet', 'no leaks'], ['locked', 'not yet']]
        .map(function (k) { return h('span', { class: 'k-' + k[0], text: k[1] }); })));
  }
  function dayCell(d, t) {
    var future = d > t, n = future ? 0 : fresh(d).length, have = future ? 0 : owned(d).length;
    var state = future ? 'locked' : n ? 'ready' : have ? 'done' : 'quiet';
    var mark = { locked: '', ready: '\u2605' + n, done: '\u2713', quiet: '\u2013' }[state];
    var says = { locked: 'not open yet', ready: plural(n, have ? 'new card' : 'card') + ' to rip', done: 'opened, ' + plural(have, 'card'), quiet: 'no leaks' }[state];
    return h('button', {
      class: 'day ' + state + (d === sel ? ' sel' : '') + (d === t ? ' today' : ''), type: 'button',
      disabled: state === 'locked' || (state === 'quiet' && d !== t), title: label(d) + ': ' + says,
      'aria-label': label(d) + (d === t ? ', today' : '') + ': ' + says, 'aria-pressed': d === sel ? 'true' : 'false',
      onclick: function () { Party.unlock(); sel = d; show('home'); land(); },
    }, [h('span', { class: 'pk', 'aria-hidden': 'true' }, [h('i')]), h('b', { text: String(L.dayDate(d, DATA.year).d) }), h('span', { class: 'mark', text: mark }), d === t ? h('em', { text: 'today' }) : null]);
  }
  function renderBanner() {
    var t = today(), n = DATA.days[t] ? fresh(t).length : 0;
    var show_ = n && !(sel === t && mode === 'sealed');
    banner.hidden = !show_;
    if (!show_) return banner.replaceChildren();
    var again = packsOf(t).length > 0;
    banner.replaceChildren(
      h('span', { text: again ? plural(n, 'fresh leak') + ' today' : 'Today\u2019s pack is in' }),
      button('Gimme', function () { Party.unlock(); sel = t; show('sealed'); land(); }, 'primary'));
  }
  function renderChip() {
    var chip = document.getElementById('chip'), t = today();
    var n = (DATA.days[t] || []).length;
    chip.textContent = t < 1 ? 'Opens 1 December' : asOf(t) || 'Today: ' + (n ? plural(n, 'leak') : 'all quiet');
    document.getElementById('nosave').hidden = saving;
  }

  // mode: home picks sealed, spread or empty for the selected day
  function show(next) {
    stop();
    mode = next;
    if (mode === 'home') mode = fresh(sel).length ? 'sealed' : owned(sel).length ? 'spread' : 'empty';
    stage.className = 'stage is-' + mode; // prefixed: ".sealed" already styles the calendar's locked doors
    if (mode === 'sealed') showSealed();
    else if (mode === 'reveal') showReveal();
    else if (mode === 'spread') showSpread();
    else showEmpty();
    renderShelf(); renderBanner(); renderChip();
  }

  /* ---------- keeping up with new breaches ---------- */
  var seenToday = 0;
  function refreshViews() {
    // Never yank a pack out of someone's hands, or cards they are flicking through.
    if (mode === 'empty' && fresh(sel).length) show('home');
    else if (mode === 'sealed' && pack && !pack.busy()) show('sealed');
    else if (mode === 'spread') show('spread');
    else { renderShelf(); renderBanner(); renderChip(); }
  }
  function poll() {
    if (document.visibilityState !== 'visible') return;
    fetch('../data.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (next) {
      if (!next || next.edition !== DATA.edition || !next.days) return;
      var t = today();
      if (next.builtAt === DATA.builtAt && t === seenToday) return;
      var same = JSON.stringify(next.days) === JSON.stringify(DATA.days) && t === seenToday;
      var rolled = t !== seenToday;
      DATA = next; seenToday = t;
      if (same) return renderChip();
      if (rolled && (mode === 'empty' || mode === 'spread')) { sel = homeDay(); return show('home'); }
      refreshViews();
    }).catch(function () { /* offline: keep what we have */ });
  }

  /* ---------- boot ---------- */
  if (DATA.sample) document.getElementById('sample-badge').hidden = false;
  var soundBtn = document.getElementById('sound');
  function drawSound() {
    var off = Party.isMuted();
    soundBtn.replaceChildren(svg('<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9H3Z" fill="currentColor"/>' +
      (off ? '<path d="m16.5 9 5 6m0-6-5 6"/>' : '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13"/>') + '</svg>'));
    soundBtn.title = off ? 'Sound off' : 'Sound on';
    soundBtn.setAttribute('aria-pressed', off ? 'false' : 'true');
  }
  soundBtn.addEventListener('click', function () { Party.setMuted(!Party.isMuted()); drawSound(); });
  drawSound();
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    state = read() || { v: 1, days: {} };
    refreshViews();
  });
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 3 * 60 * 1000);
  seenToday = today();
  sel = homeDay();
  show('home');
  poll();
})();
