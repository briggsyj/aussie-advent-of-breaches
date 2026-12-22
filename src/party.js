/* The celebration when today's door comes off: sleigh bells, snow, baubles and mistletoe.
   No assets: particles are drawn on a canvas, sound is synthesised with Web Audio. */
(function () {
  'use strict';

  var SOUND_KEY = 'aussie-advent-sound'; // not "aussie-advent:", which is cleared per edition
  var muted = false;
  try { muted = localStorage.getItem(SOUND_KEY) === 'off'; } catch (e) { /* private mode */ }

  /* ---------- sound ---------- */
  var ac = null, out = null, noise = null;

  // Browsers only allow audio after a tap, click or key press, so call this from those.
  function unlock() {
    if (muted) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ac) {
      ac = new AC();
      var squash = ac.createDynamicsCompressor();
      out = ac.createGain();
      out.gain.value = 0.3;
      out.connect(squash);
      squash.connect(ac.destination);
      noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.09), ac.sampleRate);
      var d = noise.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    }
    if (ac.state === 'suspended') ac.resume();
  }

  function ping(freq, at, level, decay) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g); g.connect(out);
    o.start(at); o.stop(at + decay + 0.02);
  }

  // One shake of a sleigh-bell strap: a few clashing high partials plus a rattle.
  function shake(at, level) {
    [2093, 2794, 3520, 4435, 5274].forEach(function (f) {
      ping(f * (0.98 + Math.random() * 0.04), at + Math.random() * 0.02, level * 0.22, 0.08 + Math.random() * 0.14);
    });
    var src = ac.createBufferSource(), hp = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noise;
    hp.type = 'highpass'; hp.frequency.value = 6500;
    g.gain.value = level * 0.35;
    src.connect(hp); hp.connect(g); g.connect(out);
    src.start(at);
  }

  function chime(freq, at, len) {
    ping(freq, at, 0.5, len);
    ping(freq * 2.76, at, 0.14, len * 0.5);
    ping(freq * 5.4, at, 0.05, len * 0.25);
  }

  function tinkle() {
    if (muted || !ac) return;
    shake(ac.currentTime + 0.01, 0.5);
  }

  // Sleigh bells under the chorus of "Jingle Bells" (1857, public domain).
  function jingle() {
    if (muted || !ac) return;
    var E = 659.25, G = 783.99, C = 523.25, D = 587.33, beat = 0.17;
    var t0 = ac.currentTime + 0.03;
    [[E, 0, 1], [E, 1, 1], [E, 2, 2], [E, 4, 1], [E, 5, 1], [E, 6, 2], [E, 8, 1], [G, 9, 1], [C, 10, 1.5], [D, 11.5, 0.5], [E, 12, 4]]
      .forEach(function (n) { chime(n[0], t0 + n[1] * beat, 0.25 + n[2] * 0.22); });
    for (var i = 0; i < 16; i++) shake(t0 + i * beat, i % 2 ? 0.55 : 1);
    for (var j = 0; j < 8; j++) shake(t0 + 16 * beat + j * 0.07, 0.8 - j * 0.08); // closing flourish
  }

  /* ---------- trumpet, for the booster packs ---------- */
  // Bugle-call notes (the harmonic series on F), kept in a trumpet's low and middle register.
  var F3 = 174.61, A3 = 220, C4 = 261.63, F4 = 349.23, A4 = 440, C5 = 523.25, F5 = 698.46, Eb4 = 311.13;
  var HARMONICS = [0, 0.85, 1, 0.9, 0.72, 0.5, 0.34, 0.22, 0.14, 0.09, 0.05, 0.03]; // strength of each overtone
  var tone = null;

  // One player: the harmonic recipe, a bell resonance, and a filter that opens on the tongued attack.
  function horn(freq, at, len, level) {
    if (!tone) tone = ac.createPeriodicWave(new Float32Array(HARMONICS.length), new Float32Array(HARMONICS));
    var o = ac.createOscillator(), lp = ac.createBiquadFilter(), bell = ac.createBiquadFilter(), g = ac.createGain();
    var lfo = ac.createOscillator(), depth = ac.createGain(), end = at + len + 0.09;
    o.setPeriodicWave(tone);
    o.frequency.setValueAtTime(freq * 0.982, at); // lips catching the note
    o.frequency.exponentialRampToValueAtTime(freq, at + 0.05);
    lp.type = 'lowpass'; lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(freq * 1.5, at);
    lp.frequency.exponentialRampToValueAtTime(Math.min(3000, freq * 8), at + 0.05);
    lp.frequency.exponentialRampToValueAtTime(Math.min(2200, freq * 5), at + 0.2);
    bell.type = 'peaking'; bell.frequency.value = 1200; bell.Q.value = 1.1; bell.gain.value = 6;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.035);
    g.gain.exponentialRampToValueAtTime(level * 0.82, at + Math.max(0.06, len * 0.8));
    g.gain.exponentialRampToValueAtTime(0.0001, end - 0.01);
    lfo.frequency.value = 5.3;
    depth.gain.setValueAtTime(0, at);
    depth.gain.setValueAtTime(0, at + 0.22); // vibrato only on held notes
    depth.gain.linearRampToValueAtTime(13, at + 0.45); // cents
    lfo.connect(depth); depth.connect(o.detune);
    o.connect(lp); lp.connect(bell); bell.connect(g); g.connect(out);
    o.start(at); o.stop(end);
    lfo.start(at); lfo.stop(end);
  }
  // notes: [frequency, start beat, beats]
  function play(notes, beat, level, delay) {
    if (muted || !ac) return;
    var t0 = ac.currentTime + 0.01 + (delay || 0);
    notes.forEach(function (n) { horn(n[0], t0 + n[1] * beat, n[2] * beat * 0.92, level); });
  }

  function toot() { play([[C4, 0, 1]], 0.14, 0.34); }

  // Climbs the bugle as the foil gives way.
  var lastStep = -1;
  function rip(progress) {
    var step = Math.min(5, Math.floor(progress * 6));
    if (step === lastStep) return;
    lastStep = step;
    play([[[F3, A3, C4, F4, A4, C5][step], 0, 1]], 0.12, 0.32);
  }

  // "Charge!" for a clean rip; a rowdy blast first for a messy one.
  function fanfare(messy) {
    lastStep = -1;
    var charge = [[C4, 0, 1], [F4, 1, 1], [A4, 2, 1], [C5, 3, 2], [A4, 5, 1], [C5, 6, 5], [F4, 6, 5], [A3, 6, 5]];
    if (messy) play([[F3, 0, 3], [A3, 0, 3], [C4, 0, 3], [Eb4, 0, 3]], 0.1, 0.2);
    play(charge, 0.13, 0.3, messy ? 0.33 : 0);
  }

  // A card turning over.
  function flip() { play([[F4, 0, 1], [C5, 1, 1]], 0.07, 0.2); }

  // The rarer the card, the longer the fanfare.
  function reveal(tier) {
    var calls = [
      [[F4, 0, 1]],
      [[C4, 0, 1], [F4, 1, 2]],
      [[F4, 0, 1], [A4, 1, 1], [C5, 2, 1], [F5, 3, 5], [A4, 3, 5]],
      [[C4, 0, 0.6], [C4, 0.7, 0.6], [C4, 1.4, 0.6], [F4, 2, 3], [C4, 5, 1], [F4, 6, 1], [A4, 7, 1], [F5, 8, 8], [C5, 8, 8], [A4, 8, 8], [F3, 8, 8]],
    ];
    play(calls[tier] || calls[0], 0.12, tier === 3 ? 0.24 : 0.3, 0.22);
  }

  function isMuted() { return muted; }
  function setMuted(v) {
    muted = !!v;
    try { localStorage.setItem(SOUND_KEY, muted ? 'off' : 'on'); } catch (e) { /* ignore */ }
    if (muted) { if (ac) ac.suspend(); } else { unlock(); tinkle(); }
  }

  /* ---------- particles ---------- */
  var LIFE = 6.5, FADE = 1.3;
  var BAUBLES = [['#FF8A8A', '#B3202E'], ['#FFE9AE', '#D99A1E'], ['#9BE0BF', '#1F7A55'], ['#B8DBFF', '#2A6DB5']];
  var canvas = null, raf = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function drawFlake(g, p) {
    g.fillStyle = 'rgba(255,255,255,' + p.alpha + ')';
    g.strokeStyle = g.fillStyle;
    if (p.r < 3.4) { g.beginPath(); g.arc(0, 0, p.r, 0, 7); g.fill(); return; }
    g.lineWidth = 1.4;
    g.beginPath();
    for (var i = 0; i < 3; i++) {
      var a = i * Math.PI / 3, x = Math.cos(a) * p.r * 1.7, y = Math.sin(a) * p.r * 1.7;
      g.moveTo(-x, -y); g.lineTo(x, y);
    }
    g.stroke();
  }

  function drawBauble(g, p) {
    var r = p.r;
    var fill = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    fill.addColorStop(0, p.c[0]); fill.addColorStop(1, p.c[1]);
    g.strokeStyle = '#F7D27A'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, -r - r * 0.34, r * 0.2, 0, 7); g.stroke();
    g.fillStyle = '#E8B84B'; g.fillRect(-r * 0.28, -r - r * 0.2, r * 0.56, r * 0.32);
    g.fillStyle = fill; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.65)';
    g.beginPath(); g.ellipse(-r * 0.4, -r * 0.42, r * 0.24, r * 0.14, -0.7, 0, 7); g.fill();
  }

  function leaf(g, angle, len, color) {
    g.save(); g.rotate(angle);
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.35, -len * 0.3, len * 0.9, -len * 0.24, len, 0);
    g.bezierCurveTo(len * 0.8, len * 0.22, len * 0.3, len * 0.18, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.8, 0); g.stroke();
    g.restore();
  }

  function drawMistletoe(g, p) {
    var s = p.r;
    g.strokeStyle = '#4C7A34'; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, -s * 0.7); g.lineTo(0, 0); g.stroke();
    leaf(g, Math.PI * 0.16, s, '#4E9A4A');
    leaf(g, Math.PI * 0.84, s, '#3F8A45');
    leaf(g, Math.PI * 0.5, s * 0.85, '#66AD55');
    [[-0.17, 0.08], [0.17, 0.1], [0, 0.3]].forEach(function (b) {
      g.fillStyle = '#FBF8E8'; g.beginPath(); g.arc(b[0] * s, b[1] * s, s * 0.17, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,130,90,.5)'; g.beginPath(); g.arc(b[0] * s, b[1] * s + s * 0.07, s * 0.035, 0, 7); g.fill();
    });
  }

  function stop() {
    cancelAnimationFrame(raf);
    if (canvas) canvas.remove();
    canvas = null;
  }

  // (x, y) is where the door was, in viewport pixels.
  function particles(x, y) {
    stop();
    var W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas = document.createElement('canvas');
    canvas.className = 'party';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = W * dpr; canvas.height = H * dpr;
    document.body.appendChild(canvas);
    var g = canvas.getContext('2d'), bits = [], i;
    var small = W < 700 ? 0.6 : 1;

    for (i = 0; i < 240 * small; i++) {
      bits.push({ kind: drawFlake, x: rnd(0, W), y: rnd(-H * 0.9, -10), vx: 0, vy: rnd(120, 290), grav: 0, drag: 0,
        r: rnd(1.5, 5.5), alpha: rnd(0.6, 1).toFixed(2), rot: rnd(0, 7), spin: rnd(-1, 1), sway: rnd(12, 45), phase: rnd(0, 7), delay: 0 });
    }
    function burstBit(kind, extra) {
      var a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), v = rnd(280, 820) * (small < 1 ? 0.75 : 1);
      var p = { kind: kind, x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rnd(-0.6, 0.6), phase: rnd(0, 7), delay: rnd(0, 0.18) };
      for (var k in extra) p[k] = extra[k];
      bits.push(p);
    }
    for (i = 0; i < 34 * small; i++) burstBit(drawBauble, { r: rnd(9, 21), c: BAUBLES[i % 4], grav: 820, drag: 0.35, spin: rnd(-2.5, 2.5), sway: 0 });
    for (i = 0; i < 24 * small; i++) burstBit(drawMistletoe, { r: rnd(18, 32), grav: 420, drag: 1.3, spin: rnd(-1.6, 1.6), sway: 55 });

    var last = 0, age = 0;
    function frame(now) {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now; age += dt;
      if (age >= LIFE) return stop();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalAlpha = Math.min(1, (LIFE - age) / FADE);
      bits.forEach(function (p) {
        if (age < p.delay) return;
        p.vy += p.grav * dt;
        if (p.drag) { var k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
        p.x += (p.vx + Math.sin(age * 2.4 + p.phase) * p.sway) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        if (p.y < -60 || p.y > H + 60 || p.x < -60 || p.x > W + 60) return;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); p.kind(g, p); g.restore();
      });
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }

  window.AdventParty = { toot: toot, rip: rip, fanfare: fanfare, flip: flip, reveal: reveal, unlock: unlock, tinkle: tinkle, jingle: jingle, particles: particles, stop: stop, isMuted: isMuted, setMuted: setMuted };
})();
