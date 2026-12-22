/* A foil booster pack in raw WebGL: a pillowy wrapper with crimped ends that tears wherever
   you drag across it. A level swipe along the dotted line comes off clean; anything else rips
   ragged. No libraries. window.Pack3D.create() returns null without WebGL. */
(function () {
  'use strict';

  var W = 1, H = 1.6, NX = 40, ROWS = 64, TEAR = 0.855, FOV = 32 * Math.PI / 180, CAM = 4;
  var VIEW_H = 2 * CAM * Math.tan(FOV / 2); // world units visible top to bottom at the pack

  // The cut is a line (origin O, direction D) plus a wobble looked up from a 256px "profile"
  // texture. The pack is drawn once per side, each draw throwing away the other side's pixels.
  var VS = 'attribute vec3 p;attribute vec3 n;attribute vec2 t;uniform mat4 proj,model;uniform vec2 O,D;' +
    'uniform float peel,sStart,head;varying vec3 vN,vP;varying vec2 vT,vQ;' +
    'void main(){vec3 q=p,N=n;' +
    'if(peel>0.){vec2 nn=vec2(-D.y,D.x);float s=dot(p.xy-O,D),o=dot(p.xy-O,nn);' +
    'float k=peel*smoothstep(0.,.35,head-s)*step(sStart-.02,s)*exp(-abs(o)*6.);' +
    'q.z+=k*.2;q.xy+=nn*sign(o)*k*.05;N=normalize(N+vec3(nn*sign(o)*k*1.5,0.));}' +
    'vQ=p.xy;vec4 w=model*vec4(q,1.);vP=w.xyz;vN=mat3(model)*N;vT=t;gl_Position=proj*w;}';
  var FS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform sampler2D tex,prof;uniform float alpha,time,glow,side,sLo,sHi,sStart,head;uniform vec2 O,D;' +
    'varying vec3 vN,vP;varying vec2 vT,vQ;' +
    'float texel(float i){vec4 a=texture2D(prof,vec2((i+.5)/256.,.5));return (a.r*65280.+a.g*255.)/65535.*4.-2.;}' +
    'float wobble(float s){float x=clamp((s-sLo)/(sHi-sLo),0.,1.)*255.,i=floor(x);return mix(texel(i),texel(min(i+1.,255.)),x-i);}' +
    'void main(){' +
    'if(glow>0.){vec2 e=smoothstep(0.,.2,vT)*smoothstep(0.,.2,1.-vT);float g=glow*e.x*e.y;gl_FragColor=vec4(vec3(1.,.86,.45)*g,g);return;}' +
    'float rim=0.;if(side!=0.){vec2 nn=vec2(-D.y,D.x);float s=dot(vQ-O,D);float d=side*(dot(vQ-O,nn)-wobble(s));' +
    'float torn=step(sStart,s)*step(s,head);float gap=torn*smoothstep(0.,.2,head-s)*.012;' +
    'if(d<gap)discard;rim=torn*(1.-smoothstep(gap+.006,gap+.03,d));}' +
    'vec3 N=normalize(vN);vec3 V=normalize(vec3(0.,0.,4.)-vP);if(dot(N,V)<0.)N=-N;vec3 L=normalize(vec3(-.45,.55,.8));' +
    'vec4 c=texture2D(tex,vT);float diff=.58+.5*max(dot(N,L),0.);float spec=pow(max(dot(reflect(-L,N),V),0.),26.);' +
    'float band=vT.x*5.+vT.y*3.+N.x*4.+N.y*2.5;vec3 rain=.5+.5*cos(6.2831*(band*.35+vec3(0.,.33,.67)));' +
    'float sheen=smoothstep(.55,1.,sin(vT.x*11.+vT.y*6.+N.x*10.+time*.8)*.5+.5);' +
    'float crimp=(vT.y<.09||vT.y>.91)?.82+.24*step(.5,fract(vT.x*96.)):1.;' +
    'vec3 col=c.rgb*diff*crimp+rain*sheen*.2+vec3(spec*.5);col=mix(col,vec3(.96,.97,1.),rim*.92);' +
    'gl_FragColor=vec4(col*alpha,alpha);}';

  /* ---------- tiny column-major matrix maths ---------- */
  function mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function move(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
  function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
  function rotZ(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function perspective(aspect) {
    var f = 1 / Math.tan(FOV / 2), near = 0.1, far = 20;
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  }

  /* ---------- wrapper shape ---------- */
  function step(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function bulge(u, v) {
    var side = 1 - Math.pow(Math.abs(2 * u - 1), 3.2);
    return 0.11 * Math.sqrt(Math.max(0, side)) * step(0.04, 0.24, v) * step(0.04, 0.24, 1 - v);
  }
  function point(i, v) {
    var u = i / NX, y = (v - 0.5) * H;
    if (v > 0.999) y += i % 2 ? 0.022 : -0.004; // crimped teeth
    if (v < 0.001) y -= i % 2 ? 0.022 : -0.004;
    return [(u - 0.5) * W, y, bulge(u, v)];
  }
  function normal(u, v) {
    var e = 0.004;
    var dx = (bulge(Math.min(1, u + e), v) - bulge(Math.max(0, u - e), v)) / (2 * e * W);
    var dy = (bulge(u, v + e) - bulge(u, v - e)) / (2 * e * H);
    var l = Math.hypot(dx, dy, 1);
    return [-dx / l, -dy / l, 1 / l];
  }

  // Front and back faces of the whole wrapper.
  function mesh() {
    var out = [];
    [1, -1].forEach(function (face) {
      var grid = [];
      for (var r = 0; r <= ROWS; r++) {
        var v = r / ROWS, line = [];
        for (var i = 0; i <= NX; i++) {
          var u = i / NX, pos = point(i, v), n = normal(u, v);
          var tx = face > 0 ? u * 0.5 : 0.5 + (1 - u) * 0.5; // left half of the atlas is the front
          line.push([pos[0], pos[1], pos[2] * face, n[0] * face, n[1] * face, n[2] * face, tx, 1 - v]);
        }
        grid.push(line);
      }
      for (var y = 0; y < ROWS; y++) for (var x = 0; x < NX; x++) {
        [grid[y][x], grid[y][x + 1], grid[y + 1][x], grid[y + 1][x], grid[y][x + 1], grid[y + 1][x + 1]]
          .forEach(function (q) { out.push.apply(out, q); });
      }
    });
    return new Float32Array(out);
  }

  /* ---------- the cut ---------- */
  var TEAR_Y = (TEAR - 0.5) * H, HALF_W = W / 2, HALF_H = H / 2;
  function inside(a, pad) { return Math.abs(a[0]) <= HALF_W + pad && Math.abs(a[1]) <= HALF_H + pad; }
  function hash(i, seed) { var x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); }
  function noise(x, seed) { var i = Math.floor(x), f = x - i; return hash(i, seed) * (1 - f) + hash(i + 1, seed) * f - 0.5; }

  // Turns the dragged path (pack units) into a cut: a straight axis plus 256 offsets along it.
  function makeCut(path, seed) {
    var a = path[0], b = path[path.length - 1], vx = b[0] - a[0], vy = b[1] - a[1], len = Math.hypot(vx, vy);
    if (len < 0.05) return null;
    // level, and along the dotted line: that comes off clean
    var clean = Math.abs(vy) < Math.abs(vx) * 0.36 && path.every(function (q) { return q[1] > TEAR_Y - 0.17 && q[1] < HALF_H + 0.06; });
    var O = clean ? [a[0], TEAR_Y] : a, D = clean ? [vx > 0 ? 1 : -1, 0] : [vx / len, vy / len], nn = [-D[1], D[0]];
    function along(q) { return (q[0] - O[0]) * D[0] + (q[1] - O[1]) * D[1]; }
    var pts = path.map(function (q) { return [along(q), clean ? 0 : (q[0] - O[0]) * nn[0] + (q[1] - O[1]) * nn[1]]; })
      .sort(function (m, n) { return m[0] - n[0]; });
    var sLo = Infinity, sHi = -Infinity;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
      var s = along([c[0] * HALF_W, c[1] * (HALF_H + 0.03)]);
      sLo = Math.min(sLo, s - 0.02); sHi = Math.max(sHi, s + 0.02);
    });
    var offsets = new Float32Array(256), j = 0;
    for (var i = 0; i < 256; i++) {
      var s = sLo + (sHi - sLo) * i / 255;
      while (j < pts.length - 2 && pts[j + 1][0] < s) j++;
      var p0 = pts[j], p1 = pts[j + 1] || p0, k = Math.max(0, Math.min(1, (s - p0[0]) / (p1[0] - p0[0] || 1)));
      var jag = clean ? (i % 4 < 2 ? 0.005 : -0.005) + (hash(i, seed) - 0.5) * 0.006
        : noise(s * 13, seed) * 0.085 + noise(s * 47, seed + 1) * 0.035; // ragged
      offsets[i] = p0[1] + (p1[1] - p0[1]) * k + jag;
    }
    // how much of the pack's width along this line has been cut
    var t0 = -Infinity, t1 = Infinity;
    [[O[0], D[0], HALF_W], [O[1], D[1], HALF_H]].forEach(function (r) {
      if (Math.abs(r[1]) < 1e-6) return;
      var x = (-r[2] - r[0]) / r[1], y = (r[2] - r[0]) / r[1];
      t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y));
    });
    var start = along(a), head = along(b), cut = Math.max(0, Math.min(head, t1) - Math.max(start, t0));
    return { O: O, D: D, sLo: sLo, sHi: sHi, sStart: start, head: head, offsets: offsets, messy: !clean,
      t0: t0, t1: t1, cover: Math.min(cut / Math.max(0.01, (t1 - t0) * 0.72), cut / 0.3) };
  }
  function offsetAt(cut, s) {
    var x = Math.max(0, Math.min(255, (s - cut.sLo) / (cut.sHi - cut.sLo) * 255)), i = Math.floor(x);
    return cut.offsets[i] + (cut.offsets[Math.min(255, i + 1)] - cut.offsets[i]) * (x - i);
  }
  // Size and middle of the two pieces, to throw them apart convincingly.
  function halves(cut) {
    var sum = { '1': [0, 0, 0], '-1': [0, 0, 0] }, nn = [-cut.D[1], cut.D[0]];
    for (var r = 0; r < 24; r++) for (var c = 0; c < 16; c++) {
      var x = (c + 0.5) / 16 * W - HALF_W, y = (r + 0.5) / 24 * H - HALF_H, dx = x - cut.O[0], dy = y - cut.O[1];
      var k = dx * nn[0] + dy * nn[1] > offsetAt(cut, dx * cut.D[0] + dy * cut.D[1]) ? '1' : '-1';
      sum[k][0] += x; sum[k][1] += y; sum[k][2]++;
    }
    return [1, -1].map(function (side) {
      var q = sum[side], n = q[2] || 1;
      return { side: side, x: q[0] / n, y: q[1] / n, frac: q[2] / 384 };
    });
  }

  /* ---------- wrapper art (drawn with canvas 2D, then used as the texture) ---------- */
  var SKINS = [ // light, deep, accent
    ['#FF2E4D', '#7A0620', '#FFD60A'],
    ['#1FB6FF', '#14206B', '#FFE45C'],
    ['#B44CFF', '#2C0B5E', '#5CF2E0'],
    ['#3A3A52', '#07060F', '#FFC233'],
  ];
  function star(g, x, y, r, points, inner) {
    g.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var a = i * Math.PI / points - Math.PI / 2, rr = i % 2 ? r * inner : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
  }
  function fit(g, text, x, y, max, size, weight) {
    do { g.font = weight + ' ' + size + 'px Fredoka, sans-serif'; size -= 2; } while (g.measureText(text).width > max && size > 14);
    g.fillText(text, x, y);
  }
  var INK = '#0D0A26';
  function shape(g, d, fill, line) {
    var p = new Path2D(d);
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (line !== 0) { g.lineJoin = 'miter'; g.miterLimit = 6; g.lineWidth = line || 7; g.strokeStyle = INK; g.stroke(p); }
  }
  // a jagged manga impact burst
  function impact(g, spikes, outer, inner, seed, fill) {
    g.beginPath();
    for (var i = 0; i < spikes * 2; i++) {
      var a = i * Math.PI / spikes, r = i % 2 ? inner : outer * (0.8 + 0.2 * ((i * 7 + seed) % 5) / 4);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 1.08);
    }
    g.closePath(); g.fillStyle = fill; g.fill();
    g.lineJoin = 'miter'; g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
  }
  // the emblem: a padlock sprung open and split by a crack
  function brokenLock(g, skin) {
    var shackle = 'M-74 -18 L-74 -92 Q-70 -160 8 -162 Q84 -158 86 -86 L86 -74 L48 -74 L48 -88 Q44 -122 8 -122 Q-34 -120 -36 -88 L-36 -18 Z';
    var body = 'M-108 -30 L108 -30 L122 -14 L122 112 L96 138 L-108 138 L-122 122 L-122 -16 Z';
    g.save(); g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#FFF';
    g.stroke(new Path2D(shackle)); g.stroke(new Path2D(body)); g.restore();
    var steel = g.createLinearGradient(-80, -160, 90, -20);
    steel.addColorStop(0, '#FFFFFF'); steel.addColorStop(0.5, '#AEB8D8'); steel.addColorStop(0.52, '#6F79A8'); steel.addColorStop(1, '#DDE3F7');
    shape(g, shackle, steel, 9);
    var gold = g.createLinearGradient(-120, -30, 120, 140);
    gold.addColorStop(0, '#FFF7B0'); gold.addColorStop(0.45, '#FFD60A'); gold.addColorStop(0.47, '#FF9500'); gold.addColorStop(1, '#FFCB2E');
    shape(g, body, gold, 9);
    shape(g, 'M-104 -14 L-12 -14 L-56 122 L-104 122 Z', 'rgba(255,255,255,.35)', 0);
    shape(g, 'M0 22 A26 26 0 1 1 -1 22 M-11 58 L-20 104 L20 104 L11 58 Z', INK, 0);
    g.beginPath(); g.arc(0, 46, 27, 0, 7); g.fillStyle = INK; g.fill();
    // the crack
    shape(g, 'M54 -36 L26 10 L52 20 L18 70 L44 80 L14 144 L76 66 L52 58 L90 12 L64 6 L92 -36 Z', skin[1], 6);
    shape(g, 'M62 -36 L40 8 L66 14 L34 70 L56 74 L38 108 L68 68 L44 60 L80 10 L56 4 L80 -36 Z', '#FFF', 0);
  }
  function bolt(g, x, y, s, turn, fill) {
    g.save(); g.translate(x, y); g.rotate(turn); g.scale(s, s);
    shape(g, 'M-8 -60 L34 -60 L8 -12 L32 -12 L-26 64 L-8 6 L-32 6 Z', fill, 6);
    g.restore();
  }
  function paint(c, info) {
    var g = c.getContext('2d'), skin = SKINS[info.skin % SKINS.length], w = 640, h = 1024;
    var JP = '"Dela Gothic One", Fredoka, sans-serif';
    function jp(text, x, y, max, size, stroke, fill) {
      do { g.font = size + 'px ' + JP; size -= 2; } while (g.measureText(text).width > max && size > 14);
      if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(6, size / 6); g.strokeStyle = stroke; g.strokeText(text, x, y); }
      g.fillStyle = fill || '#FFF4DC'; g.fillText(text, x, y);
    }
    function base(x) {
      var fill = g.createLinearGradient(x, 0, x + w, h);
      fill.addColorStop(0, skin[0]); fill.addColorStop(1, skin[1]);
      g.fillStyle = fill; g.fillRect(x, 0, w, h);
      g.save(); g.beginPath(); g.rect(x, 0, w, h); g.clip();
      // seigaiha: the traditional overlapping-wave pattern, along the lower half
      g.strokeStyle = 'rgba(255,244,220,.2)'; g.lineWidth = 3;
      for (var row = 0; row < 16; row++) for (var col = -1; col < 8; col++) {
        var cx = x + col * 96 + (row % 2 ? 48 : 0), cy = 620 + row * 30;
        g.fillStyle = skin[1]; g.beginPath(); g.arc(cx, cy, 48, Math.PI, 0); g.fill();
        [46, 33, 20, 8].forEach(function (rr) { g.beginPath(); g.arc(cx, cy, rr, Math.PI, 0); g.stroke(); });
      }
      var fade = g.createLinearGradient(0, 560, 0, 760);
      fade.addColorStop(0, skin[1]); fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55; g.fillStyle = fade; g.fillRect(x, 560, w, 200); g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, w, 90); g.fillRect(x, h - 90, w, 90);
      g.restore();
    }
    base(0); base(w);
    g.textAlign = 'center'; g.textBaseline = 'middle';

    // the tear strip
    g.setLineDash([16, 12]); g.strokeStyle = 'rgba(255,244,220,.75)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(24, 150); g.lineTo(616, 150); g.stroke(); g.setLineDash([]);
    jp('\u2702  RIP HERE, LEGEND  \u2702', 320, 112, 560, 30);

    // the graphic: split background, focus lines, halftone, impact burst, broken lock
    g.save(); g.beginPath(); g.rect(0, 152, w, 780); g.clip();
    shape(g, 'M0 152 L640 152 L640 932 L0 932 Z', skin[0], 0);
    shape(g, 'M0 640 L640 330 L640 932 L0 932 Z', skin[1], 0);
    shape(g, 'M0 622 L640 312 L640 342 L0 652 Z', '#FFF', 0);
    shape(g, 'M0 668 L640 358 L640 372 L0 682 Z', skin[2], 0);
    g.translate(320, 556);
    for (var i = 0; i < 84; i++) {
      var a = i / 84 * Math.PI * 2, spread = 0.006 + (i * 7 % 5) * 0.004, inner = 190 + (i * 37 % 110);
      g.fillStyle = i % 4 ? 'rgba(255,255,255,.6)' : 'rgba(13,10,38,.7)';
      g.beginPath(); g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      g.lineTo(Math.cos(a - spread) * 700, Math.sin(a - spread) * 700);
      g.lineTo(Math.cos(a + spread) * 700, Math.sin(a + spread) * 700); g.fill();
    }
    g.fillStyle = 'rgba(13,10,38,.3)';
    for (var dy = -400; dy < 400; dy += 16) for (var dx = -328; dx < 328; dx += 16) {
      var far = Math.hypot(dx, dy) / 420;
      if (far > 0.6) { g.beginPath(); g.arc(dx + (dy % 32 ? 8 : 0), dy, Math.min(5.5, (far - 0.6) * 15), 0, 7); g.fill(); }
    }
    g.save(); g.rotate(-0.1);
    impact(g, 17, 292, 190, 1, '#FFF');
    impact(g, 15, 244, 166, 3, skin[2]);
    impact(g, 13, 196, 140, 2, INK);
    g.restore();
    bolt(g, -250, -138, 1.5, -0.5, skin[2]); bolt(g, 252, -160, 1.25, 0.55, '#FFF');
    bolt(g, -262, 150, 1.05, -1.05, '#FFF'); bolt(g, 258, 112, 1.1, 0.95, skin[2]);
    // shards of leaked data flying off
    [[-215, -215, 0.5, 34], [200, -232, -0.4, 26], [-270, 10, 0.9, 22], [262, -30, -0.8, 30], [-175, 205, -0.3, 26], [196, 215, 0.7, 22]].forEach(function (q, k) {
      g.save(); g.translate(q[0], q[1]); g.rotate(q[2]);
      shape(g, 'M0 ' + -q[3] + ' L' + q[3] * 0.7 + ' 0 L0 ' + q[3] + ' L' + -q[3] * 0.5 + ' 4 Z', k % 2 ? '#FFF' : skin[2], 5);
      g.restore();
    });
    g.rotate(-0.12); g.translate(0, 16); g.scale(1.08, 1.08); brokenLock(g, skin);
    g.restore();

    // title, slammed on in manga lettering
    function slam(text, x, y, max, size, tilt) {
      g.save(); g.translate(x, y); g.transform(1, tilt, -0.14, 1, 0, 0);
      g.font = size + 'px ' + JP;
      while (g.measureText(text).width > max && size > 20) g.font = (size -= 2) + 'px ' + JP;
      g.lineJoin = 'round';
      g.fillStyle = INK; g.fillText(text, 9, 11);
      g.lineWidth = 28; g.strokeStyle = INK; g.strokeText(text, 0, 0);
      g.lineWidth = 13; g.strokeStyle = '#FFF'; g.strokeText(text, 0, 0);
      var metal = g.createLinearGradient(0, -size / 2, 0, size / 2);
      metal.addColorStop(0, '#FFF7B0'); metal.addColorStop(0.5, '#FFD60A'); metal.addColorStop(0.52, '#FF7A00'); metal.addColorStop(1, '#FFD60A');
      g.fillStyle = metal; g.fillText(text, 0, 0);
      g.restore();
    }
    jp('BIG HACKS, RIP PACKS', 320, 186, 540, 28, INK);
    slam('DATA LEAK', 320, 262, 560, 94, -0.08);
    g.save(); g.translate(320, 738); g.rotate(-0.06);
    shape(g, 'M-286 -34 L296 -42 L268 36 L-304 42 Z', INK, 0);
    shape(g, 'M-304 42 L268 36 L262 48 L-308 54 Z', skin[2], 0);
    jp('BREACH BOOSTER', -6, 2, 510, 46, null, '#FFF');
    g.restore();

    // set plate
    shape(g, 'M58 806 L606 790 L574 912 L32 926 Z', INK, 0);
    shape(g, 'M70 814 L590 800 L564 902 L46 914 Z', skin[1], 0);
    jp(info.title, 320, 846, 440, 62, INK);
    jp('SET ' + info.day + '  \u00b7  ' + info.cards + (info.cards === 1 ? ' CARD' : ' CARDS'), 318, 891, 440, 24, null, skin[2]);
    if (info.asof) jp(info.asof, 320, 940, 480, 22);
    if (info.bonus) {
      g.save(); g.translate(524, 390); g.rotate(0.3);
      g.fillStyle = skin[2]; star(g, 0, 0, 92, 14, 0.74); g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
      jp('BONUS', 0, -12, 116, 32, null, INK); jp('PACK!', 0, 22, 116, 28, null, INK);
      g.restore();
    }
    // back
    g.fillStyle = '#FFF4DC';
    fit(g, 'REUSED THAT PASSWORD?', 960, 420, 520, 46, 700);
    fit(g, 'Bold. Go change it. Turn on 2FA.', 960, 484, 520, 32, 500);
    g.fillRect(830, 700, 260, 120);
    g.fillStyle = '#111';
    for (var b = 0, x = 848; x < 1070; b++) { var bw = 3 + (b * 7) % 9; g.fillRect(x, 714, bw, 92); x += bw + 4 + (b * 5) % 7; }
  }

  /* ---------- the pack ---------- */
  function create(canvas, info, hooks) {
    var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) return null;
    function shader(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }
    var vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    var loc = {};
    ['proj', 'model', 'alpha', 'time', 'glow', 'side', 'peel', 'O', 'D', 'sLo', 'sHi', 'sStart', 'head', 'tex', 'prof']
      .forEach(function (k) { loc[k] = gl.getUniformLocation(prog, k); });
    var attr = ['p', 'n', 't'].map(function (k) { var a = gl.getAttribLocation(prog, k); gl.enableVertexAttribArray(a); return a; });
    gl.uniform1i(loc.tex, 0); gl.uniform1i(loc.prof, 1);

    function texture(unit, filter) {
      var x = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, filter); });
      return x;
    }
    var art = document.createElement('canvas'); art.width = 1280; art.height = 1024;
    var tex = texture(0, gl.LINEAR), prof = texture(1, gl.NEAREST), bytes = new Uint8Array(1024);
    function upload() {
      paint(art, info);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    }
    function uploadCut() {
      for (var i = 0; i < 256; i++) {
        var v = Math.max(0, Math.min(65535, Math.round((cut.offsets[i] + 2) / 4 * 65535)));
        bytes[i * 4] = v >> 8; bytes[i * 4 + 1] = v & 255; bytes[i * 4 + 3] = 255;
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prof);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    }
    upload();
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load('400 80px "Dela Gothic One"'), document.fonts.load('700 80px Fredoka')])
        .then(function () { if (!dead) upload(); }, function () { /* fallback font is fine */ });
    }

    var body = gl.createBuffer(), glowBuf = gl.createBuffer(), data = mesh();
    gl.bindBuffer(gl.ARRAY_BUFFER, body); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    var q = function (x, y, u, v) { return [x, y, -0.002, 0, 0, 1, u, v]; }; // the lit inside of the pack
    var gx = HALF_W * 0.96, gy = HALF_H * 0.93;
    gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([].concat(q(-gx, -gy, 0, 0), q(gx, -gy, 1, 0), q(-gx, gy, 0, 1), q(-gx, gy, 0, 1), q(gx, -gy, 1, 0), q(gx, gy, 1, 1))), gl.STATIC_DRAW);

    var dead = false, raf = 0, last = 0, clock = 0, seen = true;
    var input = info.input || canvas, coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    var phase = 'idle', cut = null, pieces = null, path = [], fly = 0, run = 0, autoT = 0, seed = 1;
    var yaw = 0, pitch = 0, spin = 0, hover = null, drag = null, wiggle = 0;

    function metrics() {
      var r = canvas.getBoundingClientRect(), ppu = r.height / VIEW_H;
      return { r: r, ppu: ppu, cx: r.width / 2, cy: r.height / 2 };
    }
    function screen(a, m) { return { x: m.r.left + m.cx + a[0] * m.ppu, y: m.r.top + m.cy - a[1] * m.ppu }; }
    function onCut(s) {
      var o = offsetAt(cut, s);
      return [cut.O[0] + cut.D[0] * s - cut.D[1] * o, cut.O[1] + cut.D[1] * s + cut.D[0] * o];
    }

    function setCut(next) {
      if (!next) return;
      var grew = !cut || next.head > cut.head + 0.01;
      cut = next;
      uploadCut();
      if (grew && hooks.tear && inside(onCut(cut.head), 0.02)) {
        var at = screen(onCut(cut.head), metrics());
        hooks.tear(Math.min(1, cut.cover), at.x, at.y, cut.messy);
      }
      if (cut.cover >= 1 && phase !== 'auto') finish();
    }
    // Enough is cut: let the rip run out to both edges.
    function finish() {
      if (phase === 'run' || phase === 'fly' || phase === 'done') return;
      phase = 'run'; run = 0; drag = null;
      cut.from = [cut.sStart, cut.head];
    }
    function burst() {
      phase = 'fly'; fly = 0;
      pieces = halves(cut);
      if (!hooks.burst) return;
      var m = metrics(), pts = [], a = Math.max(cut.sLo, cut.t0), b = Math.min(cut.sHi, cut.t1);
      for (var i = 0; i <= 10; i++) pts.push(screen(onCut(a + (b - a) * i / 10), m));
      var mid = pts[5];
      hooks.burst({ messy: cut.messy, points: pts, centreX: mid.x, y: mid.y, width: W * m.ppu });
    }

    function draw(buf, count, model, alpha) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.vertexAttribPointer(attr[0], 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(attr[1], 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(attr[2], 2, gl.FLOAT, false, 32, 24);
      gl.uniformMatrix4fv(loc.model, false, model);
      gl.uniform1f(loc.alpha, alpha);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }

    function frame(now) {
      if (dead) return;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now; clock += dt;
      if (phase === 'auto') { // the button: a tidy swipe along the dotted line
        autoT += dt / 0.6;
        setCut(makeCut([[-0.56, TEAR_Y], [-0.56 + 1.12 * Math.min(1, autoT), TEAR_Y]], seed));
        if (autoT >= 1) finish();
      } else if (phase === 'run') {
        run = Math.min(1, run + dt / 0.16);
        cut.sStart = cut.from[0] + (cut.sLo - cut.from[0]) * run;
        cut.head = cut.from[1] + (cut.sHi + 0.4 - cut.from[1]) * run;
        if (run >= 1) burst();
      } else if (phase === 'heal') { // let go early: it closes back up
        cut.head -= dt * 3;
        if (cut.head <= cut.sStart) { cut = null; phase = 'idle'; }
      } else if (phase === 'fly') {
        fly += dt;
        if (fly >= 1.15) { phase = 'done'; if (hooks.opened) hooks.opened(); if (dead) return; }
      }

      var dpr = Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1);
      var cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(loc.proj, false, mul(perspective(cw / Math.max(1, ch)), move(0, 0, -CAM)));
      gl.uniform1f(loc.time, clock);

      // pose: idle float and lean; hold still and flat while a finger is on it, so the cut lands where drawn
      var busy = phase !== 'idle' || drag && drag.mode !== 'spin';
      var wantYaw = busy ? 0 : hover ? hover[0] * 0.5 : Math.sin(clock * 0.9) * 0.28;
      var wantPitch = busy ? 0 : hover ? hover[1] * 0.28 : Math.sin(clock * 0.7) * 0.06;
      if (!drag || drag.mode !== 'spin') spin *= Math.exp(-dt * (busy ? 14 : 2.2));
      var ease = Math.min(1, dt * (busy ? 20 : 7));
      yaw += (wantYaw - yaw) * ease; pitch += (wantPitch - pitch) * ease;
      wiggle = Math.max(0, wiggle - dt * 1.8);
      var roll = Math.sin(clock * 34) * 0.07 * wiggle;
      var bob = busy ? 0 : Math.sin(clock * 1.6) * 0.025;
      var pose = mul(move(0, bob, 0), mul(rotY(yaw + spin), mul(rotX(pitch), rotZ(roll))));

      // uniforms for the cut
      if (cut) {
        gl.uniform2f(loc.O, cut.O[0], cut.O[1]); gl.uniform2f(loc.D, cut.D[0], cut.D[1]);
        gl.uniform1f(loc.sLo, cut.sLo); gl.uniform1f(loc.sHi, cut.sHi);
        gl.uniform1f(loc.sStart, cut.sStart); gl.uniform1f(loc.head, cut.head);
        var shine = phase === 'fly' || phase === 'done' ? Math.max(0, 1 - fly / 0.9) : 0.85;
        gl.uniform1f(loc.side, 0); gl.uniform1f(loc.peel, 0); gl.uniform1f(loc.glow, shine);
        if (shine > 0.01) draw(glowBuf, 6, pose, 1);
      }
      gl.uniform1f(loc.glow, 0);
      if (!cut) {
        gl.uniform1f(loc.side, 0); gl.uniform1f(loc.peel, 0);
        draw(body, data.length / 8, pose, 1);
      } else if (phase === 'fly' || phase === 'done') {
        var nn = [-cut.D[1], cut.D[0]];
        pieces.forEach(function (h) {
          var light = 1 - h.frac, t = Math.max(0, fly - (h.frac > 0.5 ? 0.28 : 0)); // the big half hangs on a moment
          var force = (cut.messy ? 0.5 : 0.35) + light * (cut.messy ? 1.5 : 1.1);
          var x = nn[0] * h.side * force * t + (cut.messy ? 0 : cut.D[0] * light * t * 0.9);
          var y = nn[1] * h.side * force * t + light * t * 1.2 - t * t * (cut.messy ? 2.6 : 2.2);
          var turn = -h.side * cut.D[0] * light * t * (cut.messy ? 5 : 3) + (cut.messy ? h.side * t * 1.2 : 0);
          var model = mul(pose, mul(move(h.x + x, h.y + y, light * t * 0.7),
            mul(rotZ(turn), mul(rotX(t * light * (cut.messy ? 3.4 : 2)), move(-h.x, -h.y, 0)))));
          gl.uniform1f(loc.side, h.side); gl.uniform1f(loc.peel, light);
          draw(body, data.length / 8, model, Math.max(0, 1 - Math.max(0, t - 0.4) / 0.6));
        });
      } else {
        [1, -1].forEach(function (side) {
          gl.uniform1f(loc.side, side); gl.uniform1f(loc.peel, 1);
          draw(body, data.length / 8, pose, 1);
        });
      }
      raf = seen || phase !== 'idle' ? requestAnimationFrame(frame) : 0; // no drawing off screen
    }

    /* ---------- input: drag across the pack to tear it any way you like; drag beside it to spin ---------- */
    function toPack(e) {
      var m = metrics();
      return [(e.clientX - m.r.left - m.cx) / m.ppu, -(e.clientY - m.r.top - m.cy) / m.ppu];
    }
    function down(e) {
      if (drag || (phase !== 'idle' && phase !== 'heal') || (e.button != null && e.button > 0)) return; // one finger at a time
      e.preventDefault();
      cut = null; phase = 'idle';
      var at = toPack(e);
      seed = Math.random() * 100;
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, spin: spin, last: at, mode: null };
      path = inside(at, 0.03) ? [at] : [];
      try { input.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      if (hooks.grab) hooks.grab();
    }
    function moved(e) {
      var at = toPack(e), m = metrics();
      if (e.pointerType === 'mouse') hover = [(e.clientX - m.r.left - m.cx) / (m.r.width / 2), (e.clientY - m.r.top - m.cy) / (m.r.height / 2)];
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.mode && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 7) return;
      if (drag.mode !== 'tear') {
        // starting on the pack, or slicing into it from outside, tears
        var cross = inside(at, 0) || inside([(at[0] + drag.last[0]) / 2, (at[1] + drag.last[1]) / 2], 0);
        if (path.length || cross) { drag.mode = 'tear'; if (!path.length) path = [drag.last]; }
        else { drag.mode = 'spin'; spin = drag.spin + (e.clientX - drag.px) / 90; }
      }
      drag.last = at;
      if (drag.mode !== 'tear') return;
      var tail = path[path.length - 1];
      if (Math.hypot(at[0] - tail[0], at[1] - tail[1]) < 0.015) return;
      path.push(at);
      setCut(makeCut(path, seed));
    }
    function up(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      if (e.type === 'pointerup' && !d.mode) { wiggle = 1; if (hooks.tap) hooks.tap(); }
      if (cut && phase === 'idle') { if (cut.cover >= 0.5) finish(); else phase = 'heal'; }
      if (e.pointerType !== 'mouse') hover = null;
    }
    function left() { if (!drag) hover = null; }
    function lost(e) { e.preventDefault(); if (hooks.lost) hooks.lost(); }
    input.addEventListener('pointerdown', down);
    input.addEventListener('pointermove', moved);
    input.addEventListener('pointerup', up);
    input.addEventListener('pointercancel', up);
    input.addEventListener('pointerleave', left);
    canvas.addEventListener('webglcontextlost', lost);
    raf = requestAnimationFrame(frame);
    var watch = window.IntersectionObserver && new IntersectionObserver(function (entries) {
      seen = entries[entries.length - 1].isIntersecting;
      if (seen && !raf && !dead) { last = 0; raf = requestAnimationFrame(frame); }
    });
    if (watch) watch.observe(canvas);

    return {
      rip: function () { if (phase === 'idle' || phase === 'heal') { drag = null; cut = null; autoT = 0; phase = 'auto'; if (!raf) raf = requestAnimationFrame(frame); } },
      busy: function () { return phase !== 'idle' || !!drag; },
      destroy: function () {
        dead = true; cancelAnimationFrame(raf);
        if (watch) watch.disconnect();
        canvas.removeEventListener('webglcontextlost', lost);
        var ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext(); // browsers only allow a handful of live contexts
      },
    };
  }

  window.Pack3D = { create: create };
})();
