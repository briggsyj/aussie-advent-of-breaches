/* A foil booster pack in raw WebGL: a pillowy wrapper with crimped ends whose top strip
   tears off under your finger. No libraries. window.Pack3D.create() returns null without WebGL. */
(function () {
  'use strict';

  var W = 1, H = 1.6, NX = 40, TEAR = 0.855, FOV = 32 * Math.PI / 180, CAM = 4;
  var VIEW_H = 2 * CAM * Math.tan(FOV / 2); // world units visible top to bottom at the pack

  var VS = 'attribute vec3 p;attribute vec3 n;attribute vec2 t;uniform mat4 proj,model;varying vec3 vN,vP;varying vec2 vT;' +
    'void main(){vec4 w=model*vec4(p,1.);vP=w.xyz;vN=mat3(model)*n;vT=t;gl_Position=proj*w;}';
  var FS = 'precision mediump float;uniform sampler2D tex;uniform float alpha,time,glow;varying vec3 vN,vP;varying vec2 vT;' +
    'void main(){' +
    'if(glow>0.){float g=glow*(1.-vT.y)*smoothstep(0.,.12,vT.x)*smoothstep(0.,.12,1.-vT.x);gl_FragColor=vec4(vec3(1.,.83,.42)*g,g);return;}' +
    'vec3 N=normalize(vN);vec3 V=normalize(vec3(0.,0.,4.)-vP);if(dot(N,V)<0.)N=-N;vec3 L=normalize(vec3(-.45,.55,.8));' +
    'vec4 c=texture2D(tex,vT);float diff=.58+.5*max(dot(N,L),0.);float spec=pow(max(dot(reflect(-L,N),V),0.),26.);' +
    'float band=vT.x*5.+vT.y*3.+N.x*4.+N.y*2.5;vec3 rain=.5+.5*cos(6.2831*(band*.35+vec3(0.,.33,.67)));' +
    'float sheen=smoothstep(.55,1.,sin(vT.x*11.+vT.y*6.+N.x*10.+time*.8)*.5+.5);' +
    'float crimp=(vT.y<.09||vT.y>.91)?.82+.24*step(.5,fract(vT.x*96.)):1.;' +
    'vec3 col=c.rgb*diff*crimp+rain*sheen*.2+vec3(spec*.5);gl_FragColor=vec4(col*alpha,alpha);}';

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
  var jag = [];
  for (var i = 0; i <= NX; i++) jag.push((Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.022);
  function point(i, v) {
    var u = i / NX, y = (v - 0.5) * H;
    if (v > 0.999) y += i % 2 ? 0.022 : -0.004; // crimped teeth
    if (v < 0.001) y -= i % 2 ? 0.022 : -0.004;
    if (Math.abs(v - TEAR) < 0.001) y += jag[i];
    return [(u - 0.5) * W, y, bulge(u, v)];
  }
  function normal(u, v) {
    var e = 0.004;
    var dx = (bulge(Math.min(1, u + e), v) - bulge(Math.max(0, u - e), v)) / (2 * e * W);
    var dy = (bulge(u, v + e) - bulge(u, v - e)) / (2 * e * H);
    var l = Math.hypot(dx, dy, 1);
    return [-dx / l, -dy / l, 1 / l];
  }

  // Front and back faces of the slice v0..v1. deform(i, pos, nrm) may bend it.
  function slice(v0, v1, rows, deform) {
    var out = [];
    [1, -1].forEach(function (face) {
      var grid = [];
      for (var r = 0; r <= rows; r++) {
        var v = v0 + (v1 - v0) * r / rows, line = [];
        for (var i = 0; i <= NX; i++) {
          var u = i / NX, pos = point(i, v), n = normal(u, v);
          pos[2] *= face; n = [n[0] * face, n[1] * face, n[2] * face];
          if (deform) deform(i, pos, n);
          var tx = face > 0 ? u * 0.5 : 0.5 + (1 - u) * 0.5; // left half of the atlas is the front
          line.push([pos[0], pos[1], pos[2], n[0], n[1], n[2], tx, 1 - v]);
        }
        grid.push(line);
      }
      for (var y = 0; y < rows; y++) for (var x = 0; x < NX; x++) {
        [grid[y][x], grid[y][x + 1], grid[y + 1][x], grid[y + 1][x], grid[y][x + 1], grid[y + 1][x + 1]]
          .forEach(function (q) { out.push.apply(out, q); });
      }
    });
    return new Float32Array(out);
  }

  /* ---------- wrapper art (drawn with canvas 2D, then used as the texture) ---------- */
  var SKINS = [
    ['#D63245', '#7A1420', '#F7D27A'],
    ['#1F8A62', '#0B3B2A', '#F7D27A'],
    ['#3567C9', '#152A5E', '#FFE9AE'],
    ['#B98418', '#5C3A06', '#FFF4DC'],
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
  function paint(c, info) {
    var g = c.getContext('2d'), skin = SKINS[info.skin % SKINS.length], w = 640, h = 1024;
    function base(x) {
      var fill = g.createLinearGradient(x, 0, x + w, h);
      fill.addColorStop(0, skin[0]); fill.addColorStop(1, skin[1]);
      g.fillStyle = fill; g.fillRect(x, 0, w, h);
      g.save(); g.beginPath(); g.rect(x, 0, w, h); g.clip();
      g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 16;
      for (var k = -h; k < w; k += 56) { g.beginPath(); g.moveTo(x + k, 0); g.lineTo(x + k + h, h); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, w, 90); g.fillRect(x, h - 90, w, 90);
      g.restore();
    }
    base(0); base(w);
    g.textAlign = 'center'; g.textBaseline = 'middle';

    // the tear strip
    g.setLineDash([16, 12]); g.strokeStyle = 'rgba(255,244,220,.75)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(24, 150); g.lineTo(616, 150); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#FFF4DC'; fit(g, '\u2702  RIP HERE, LEGEND  \u2702', 320, 112, 560, 32, 700);

    g.save(); g.translate(0, 36);
    // sunburst and ornament
    g.save(); g.translate(320, 520);
    g.fillStyle = 'rgba(255,244,220,.13)';
    for (var i = 0; i < 18; i++) { g.rotate(Math.PI / 9); g.beginPath(); g.moveTo(0, 0); g.lineTo(-44, -430); g.lineTo(44, -430); g.fill(); }
    g.restore();
    g.fillStyle = '#E8B84B'; g.fillRect(292, 356, 56, 36);
    g.strokeStyle = skin[2]; g.lineWidth = 8; g.beginPath(); g.arc(320, 342, 20, 0, 7); g.stroke();
    var ball = g.createRadialGradient(262, 470, 20, 320, 530, 170);
    ball.addColorStop(0, '#FFFDF5'); ball.addColorStop(0.45, skin[2]); ball.addColorStop(1, '#8A5A10');
    g.fillStyle = ball; g.beginPath(); g.arc(320, 530, 150, 0, 7); g.fill();
    // an open padlock on the bauble
    g.strokeStyle = skin[1]; g.lineWidth = 22; g.lineCap = 'round';
    g.beginPath(); g.moveTo(282, 520); g.lineTo(282, 482); g.arc(322, 482, 40, Math.PI, 0); g.lineTo(362, 494); g.stroke();
    g.fillStyle = skin[1]; g.fillRect(258, 520, 124, 92);
    g.fillStyle = skin[2]; g.beginPath(); g.arc(320, 556, 15, 0, 7); g.fill(); g.fillRect(314, 560, 12, 30);
    g.fillStyle = '#FFF4DC';
    [[108, 400, 24], [548, 456, 16], [126, 660, 14], [522, 672, 26], [470, 362, 11]].forEach(function (s) { star(g, s[0], s[1], s[2], 4, 0.3); g.fill(); });

    g.restore();
    g.fillStyle = '#FFF4DC';
    fit(g, 'GET HACKS, RIP PACKS', 320, 196, 540, 38, 700);
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowOffsetY = 6; g.shadowBlur = 4;
    fit(g, 'BREACH', 320, 270, 540, 106, 700);
    g.fillStyle = skin[2]; fit(g, 'BOOSTER', 320, 358, 540, 86, 700);
    g.shadowColor = 'transparent'; g.shadowOffsetY = 0; g.shadowBlur = 0;
    g.fillStyle = '#FFF4DC';
    fit(g, info.title, 320, 790, 520, 76, 700);
    fit(g, info.cards + (info.cards === 1 ? ' CARD' : ' CARDS'), 320, 852, 480, 38, 600);
    if (info.asof) fit(g, info.asof, 320, 896, 480, 28, 500);
    if (info.bonus) {
      g.save(); g.translate(505, 690); g.rotate(-0.35);
      g.fillStyle = skin[2]; g.fillRect(-190, -30, 380, 60);
      g.fillStyle = skin[1]; fit(g, 'BONUS PACK', 0, 2, 340, 36, 700);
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
    ['proj', 'model', 'alpha', 'time', 'glow'].forEach(function (k) { loc[k] = gl.getUniformLocation(prog, k); });
    var attr = ['p', 'n', 't'].map(function (k) { var a = gl.getAttribLocation(prog, k); gl.enableVertexAttribArray(a); return a; });

    var art = document.createElement('canvas'); art.width = 1280; art.height = 1024;
    var tex = gl.createTexture();
    function upload() {
      paint(art, info);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
    }
    upload();
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load('700 80px Fredoka'), document.fonts.load('600 40px Fredoka'), document.fonts.load('500 30px Fredoka')])
        .then(function () { if (!dead) upload(); }, function () { /* fallback font is fine */ });
    }

    var bodyBuf = gl.createBuffer(), stripBuf = gl.createBuffer(), glowBuf = gl.createBuffer();
    var bodyData = slice(0, TEAR, 40);
    gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuf); gl.bufferData(gl.ARRAY_BUFFER, bodyData, gl.STATIC_DRAW);

    var dead = false, raf = 0, last = 0, clock = 0;
    var phase = 'idle', p = 0, dir = 1, fly = 0;
    var yaw = 0, pitch = 0, spin = 0, hover = null, drag = null, wiggle = 0;

    function metrics() {
      var r = canvas.getBoundingClientRect(), ppu = r.height / VIEW_H;
      return { r: r, ppu: ppu, cx: r.width / 2, cy: r.height / 2, tearY: r.height / 2 - (TEAR - 0.5) * H * ppu };
    }
    function tip() {
      var m = metrics();
      return { x: m.r.left + m.cx + dir * (p - 0.5) * W * m.ppu, y: m.r.top + m.tearY, width: W * m.ppu, centreX: m.r.left + m.cx };
    }
    function setTear(next) {
      var up = next > p + 0.004;
      p = Math.max(0, Math.min(1, next));
      if (up && hooks.tear) { var t = tip(); hooks.tear(p, t.x, t.y); }
      if (p >= 1 && phase !== 'fly' && phase !== 'done') {
        phase = 'fly'; fly = 0; drag = null;
        if (hooks.burst) hooks.burst(tip());
      }
    }

    function bend(i, pos, n) {
      var u = dir > 0 ? i / NX : 1 - i / NX;
      var peel = step(0, 0.32, p * 1.32 - u);
      if (!peel) return;
      var a = peel * 2.1, c = Math.cos(a), s = Math.sin(a), y0 = (TEAR - 0.5) * H + jag[i];
      var dy = pos[1] - y0, z = pos[2];
      pos[1] = y0 + dy * c - z * s + peel * 0.035;
      pos[2] = dy * s + z * c;
      var ny = n[1], nz = n[2];
      n[1] = ny * c - nz * s; n[2] = ny * s + nz * c;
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
      if (phase === 'auto') setTear(p + dt / 0.75);
      else if (phase === 'idle' && p > 0 && !(drag && drag.mode === 'tear')) p = Math.max(0, p - dt * 3); // let go early: it springs shut
      else if (phase === 'fly') {
        fly += dt;
        if (fly >= 1.15) { phase = 'done'; if (hooks.opened) hooks.opened(); if (dead) return; }
      }

      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(loc.proj, false, mul(perspective(cw / Math.max(1, ch)), move(0, 0, -CAM)));
      gl.uniform1f(loc.time, clock); gl.uniform1f(loc.glow, 0);

      // pose: idle float, lean towards the pointer, free spin while dragged
      var tearing = p > 0 || phase !== 'idle';
      var wantYaw = tearing ? 0.06 : hover ? hover[0] * 0.55 : Math.sin(clock * 0.9) * 0.28;
      var wantPitch = tearing ? -0.04 : hover ? hover[1] * 0.3 : Math.sin(clock * 0.7) * 0.06;
      if (!drag || drag.mode !== 'spin') spin *= Math.exp(-dt * 2.2);
      yaw += (wantYaw - yaw) * Math.min(1, dt * 7);
      pitch += (wantPitch - pitch) * Math.min(1, dt * 7);
      wiggle = Math.max(0, wiggle - dt * 1.8);
      var roll = Math.sin(clock * 34) * 0.07 * wiggle + (phase === 'auto' || drag && drag.mode === 'tear' ? Math.sin(clock * 55) * 0.008 : 0);
      var drop = phase === 'fly' || phase === 'done' ? Math.pow(Math.max(0, fly - 0.4) / 0.75, 2) : 0;
      var pose = mul(move(0, Math.sin(clock * 1.6) * 0.025 * (tearing ? 0 : 1) - drop * 2.4, 0), mul(rotY(yaw + spin), mul(rotX(pitch), rotZ(roll))));

      draw(bodyBuf, bodyData.length / 8, pose, 1 - Math.min(1, drop));

      var strip = slice(TEAR, 1, 8, bend);
      gl.bindBuffer(gl.ARRAY_BUFFER, stripBuf); gl.bufferData(gl.ARRAY_BUFFER, strip, gl.DYNAMIC_DRAW);
      var stripPose = pose, stripAlpha = 1;
      if (phase === 'fly' || phase === 'done') {
        var y0 = (TEAR - 0.5) * H, t = fly;
        stripPose = mul(pose, mul(move(dir * t * 1.3, y0 + t * 1.6 - t * t * 0.8, t * 0.7), mul(rotZ(-dir * t * 3.2), mul(rotX(t * 2), move(0, -y0, 0)))));
        stripPose = mul(move(0, drop * 2.4, 0), stripPose);
        stripAlpha = Math.max(0, 1 - t / 0.9);
      }
      draw(stripBuf, strip.length / 8, stripPose, stripAlpha);

      // light spilling out of the opening
      var glow = phase === 'fly' || phase === 'done' ? Math.max(0, 1 - fly / 1.1) * 1.2 : p * 0.9;
      if (glow > 0.01) {
        var yt = (TEAR - 0.5) * H, len = phase === 'idle' || phase === 'auto' ? p : 1;
        var x0 = dir > 0 ? -W / 2 : W / 2 - W * len, x1 = x0 + W * len, top = yt + 0.2 + (phase === 'fly' ? fly * 0.5 : 0);
        var q = function (x, y, u, v) { return [x, y, 0.09, 0, 0, 1, u, v]; };
        var verts = [].concat(q(x0, yt - 0.02, 0, 0), q(x1, yt - 0.02, 1, 0), q(x0, top, 0, 1), q(x0, top, 0, 1), q(x1, yt - 0.02, 1, 0), q(x1, top, 1, 1));
        gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
        gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(loc.glow, glow);
        draw(glowBuf, 6, pose, 1);
        gl.depthMask(true); gl.uniform1f(loc.glow, 0);
      }
      raf = requestAnimationFrame(frame);
    }

    /* ---------- input: swipe across the top to tear, drag elsewhere to spin ---------- */
    function local(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function down(e) {
      if (phase !== 'idle' || (e.button != null && e.button > 0)) return;
      var at = local(e), m = metrics();
      var top = m.cy - H / 2 * m.ppu;
      drag = { x: at[0], y: at[1], spin: spin, from: p, mode: null, zone: at[1] > top - 40 && at[1] < top + H * m.ppu * 0.4 };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      if (hooks.grab) hooks.grab();
    }
    function moved(e) {
      var at = local(e), m = metrics();
      if (e.pointerType === 'mouse') hover = [(at[0] - m.cx) / (m.r.width / 2), (at[1] - m.cy) / (m.r.height / 2)];
      if (!drag) return;
      var dx = at[0] - drag.x, dy = at[1] - drag.y;
      if (!drag.mode) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.mode = drag.zone && Math.abs(dx) > Math.abs(dy) ? 'tear' : 'spin';
        if (drag.mode === 'tear') dir = dx > 0 ? 1 : -1;
      }
      if (drag.mode === 'tear') setTear(dx * dir / (W * m.ppu * 0.82));
      else spin = drag.spin + dx / 90;
    }
    function up(e) {
      if (!drag) return;
      var d = drag; drag = null;
      if (e.type === 'pointerup' && !d.mode) { wiggle = 1; if (hooks.tap) hooks.tap(); }
      if (d.mode === 'tear' && phase === 'idle' && p > 0.55) phase = 'auto';
      if (e.pointerType !== 'mouse') hover = null;
    }
    function left() { if (!drag) hover = null; }
    function lost(e) { e.preventDefault(); if (hooks.lost) hooks.lost(); }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', moved);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', left);
    canvas.addEventListener('webglcontextlost', lost);
    raf = requestAnimationFrame(frame);

    return {
      rip: function () { if (phase === 'idle') { drag = null; phase = 'auto'; } },
      busy: function () { return phase !== 'idle' || p > 0 || !!drag; },
      destroy: function () {
        dead = true; cancelAnimationFrame(raf);
        canvas.removeEventListener('webglcontextlost', lost);
        var ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext(); // browsers only allow a handful of live contexts
      },
    };
  }

  window.Pack3D = { create: create };
})();
