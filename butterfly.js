/* A 3D butterfly drawn with ASCII characters.
   1. Paint the wing patterns (upper side and underside) into textures.
   2. Rasterise the 3D model into a small buffer, 4 x 6 samples per character.
   3. For each character cell, pick the glyph whose ink sits where the model's ink sits.
   4. Draw the glyph grid (WebGL2, or 2D canvas where that is missing).
   Model axes: x = right wing, y = towards the head, z = up from the back.
   Several butterflies share one sheet: clear(), add(pose) for each, then show().
   Only the part of the sheet that is in use is cleared and read, so a flock stays cheap. */
'use strict';
class AsciiButterfly {
  constructor(canvas) {
    this.canvas = canvas;
    this.font = '700 {}px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
    this.chars = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    this.pop = .9;                           // strength of the tint behind the characters
    this.fore = this.paintWing(true); this.hind = this.paintWing(false);
    this.gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (this.gl) this.initGL(); else this.g = canvas.getContext('2d');
  }

  /* ---------- Wing patterns ---------- */
  static curve(pts, n = 26) {                 // [start, c1,c2,end, c1,c2,end ...] to points
    const out = [];
    for (let i = 0; i + 3 < pts.length; i += 3) for (let k = 0; k < n; k++) {
      const t = k / n, u = 1 - t, [a, b, c, d] = pts.slice(i, i + 4), f = j => u * u * u * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t * t * t * d[j];
      out.push([f(0), f(1), i / 3]);
    }
    return out;
  }
  paintWing(isFore) {
    const S = 380, X0 = .06, top = isFore ? 1.1 : .24, bottom = isFore ? -.2 : -1.2, w = Math.round(1.46 * S), h = Math.round((top - bottom) * S);
    let seed = isFore ? 7 : 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spec = isFore ? {
      line: [[.02, .1], [.3, .44], [.74, .82], [1.12, .86], [1.28, .87], [1.34, .75], [1.27, .6], [1.18, .42], [1.15, .26], [1.07, .08], [1.01, -.07], [.86, -.13], [.66, -.12], [.4, -.11], [.15, -.05], [.02, -.04]],
      wavy: [1, 2], cell: [[.04, .05], [.3, .33], [.6, .46], [.66, .24], [.4, .06]],
      ends: [[.62, .69], [.9, .82], [1.14, .86], [1.29, .7], [1.23, .5], [1.16, .32], [1.1, .15], [1.01, -.03], [.78, -.12]]
    } : {
      line: [[.02, .06], [.3, .12], [.62, .12], [.84, 0], [1.04, -.12], [1.08, -.38], [.98, -.58], [.9, -.78], [.7, -.95], [.5, -.97], [.36, -.97], [.28, -.86], [.2, -.7], [.1, -.45], [.04, -.25], [.02, -.08]],
      wavy: [1, 2], cell: [[.03, -.02], [.28, 0], [.46, -.12], [.42, -.34], [.2, -.26]],
      ends: [[.84, 0], [.99, -.2], [1.02, -.41], [.96, -.62], [.82, -.8], [.65, -.92], [.47, -.97], [.29, -.84]]
    };
    let pts = AsciiButterfly.curve(spec.line);
    pts = pts.map(([x, y, s], i) => {          // scalloped outer margin
      if (!spec.wavy.includes(s)) return [x, y];
      const p = Math.abs(Math.sin(i * Math.PI / 8.7)) * .045, l = Math.hypot(x - .4, y - (isFore ? .4 : -.35));
      return [x + (x - .4) / l * (p - .015), y + (y - (isFore ? .4 : -.35)) / l * (p - .015)];
    });
    const [, c1, c2, c3, c4] = spec.cell, root = spec.cell[0], hub = [(c2[0] + c3[0]) / 2, (c2[1] + c3[1]) / 2];
    const starts = spec.ends.map((e, i) => { const k = i / (spec.ends.length - 1); return k < .3 ? [c1[0] + (c2[0] - c1[0]) * k / .3, c1[1] + (c2[1] - c1[1]) * k / .3] : k < .7 ? [c2[0] + (c3[0] - c2[0]) * (k - .3) / .4, c2[1] + (c3[1] - c2[1]) * (k - .3) / .4] : [c3[0] + (c4[0] - c3[0]) * (k - .7) / .3, c3[1] + (c4[1] - c3[1]) * (k - .7) / .3]; });

    const paint = under => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.setTransform(S, 0, 0, -S, X0 * S, top * S); g.lineCap = g.lineJoin = 'round';
      const outline = () => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); };
      const grad = (r, stops) => { const f = g.createRadialGradient(root[0], root[1], 0, root[0], root[1], r); stops.forEach(([o, s]) => f.addColorStop(o, s)); return f; };
      const dot = (x, y, r, s) => { g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      const band = (inset, width, style) => {  // line parallel to the outer margin
        g.strokeStyle = style; g.lineWidth = width; g.beginPath();
        pts.forEach(([x, y]) => g.lineTo(hub[0] + (x - hub[0]) * inset, hub[1] + (y - hub[1]) * inset)); g.closePath(); g.stroke();
      };
      outline(); g.save(); g.clip();
      const navy = '#07124f', ink = '#050a30', n = spec.ends.length, last = n - 1;
      // Patch i sits between veins i-1 and i, k of the way from the wing's centre to its margin.
      const patch = (i, k, wide, deep, style, shift = 0) => {
        const p = spec.ends[i - 1], e = spec.ends[i], q = [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2], dx = q[0] - hub[0], dy = q[1] - hub[1], span = Math.hypot(e[0] - p[0], e[1] - p[1]) * (.35 + .65 * k);
        g.save(); g.translate(hub[0] + dx * k, hub[1] + dy * k); g.rotate(Math.atan2(e[1] - p[1], e[0] - p[0])); g.translate(shift * span, 0);
        g.fillStyle = style; g.beginPath(); g.ellipse(0, 0, span * wide, deep, 0, 0, 7); g.fill(); g.restore();
      };
      const glow = (x, y, r, col, a = 1) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, col); f.addColorStop(1, col + '00'); g.globalAlpha = a; g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1; };
      const R = isFore ? 1.5 : 1.1;
      if (!under) {
        g.fillStyle = isFore ? grad(R, [[0, '#0a6aa8'], [.25, '#0a4a9c'], [.55, '#081f6c'], [1, navy]]) : grad(R, [[0, '#0c2f78'], [.25, '#0660b4'], [.5, '#0098d4'], [.7, '#10c8e4'], [1, '#0a4aa0']]);
        g.fillRect(-1, -2, 4, 4);
        if (isFore) { glow(.78, .0, .42, '#00b4e6'); glow(.36, .02, .34, '#0890d8', .9); glow(1.0, .1, .24, '#2ae0ee', .9); glow(.5, .6, .2, '#0a8cba', .7); }
      } else {
        g.fillStyle = grad(R, [[0, '#0a7ab8'], [.3, '#0a4a9c'], [.55, '#0a2a7c'], [.8, '#0a86c8'], [1, navy]]);
        g.fillRect(-1, -2, 4, 4);
        glow(hub[0] * 1.35, hub[1] * 1.3, .32, '#00b8e6', .8); glow(.3, isFore ? .02 : -.2, .3, '#0aa0d0', .8);
      }
      if (isFore) for (let i = 1; i < 5; i++) patch(i, under ? .56 : .52, .5, under ? .1 : .125, under ? '#9a3c14' : '#74401f');
      for (let i = 0; i < 5200; i++) {         // rows of scales
        const a = rnd() * 4 - 2.4, q = Math.sqrt(rnd()) * 1.65, x = root[0] + Math.cos(a) * q, y = root[1] + Math.sin(a) * q, l = .012 + rnd() * .035;
        g.strokeStyle = rnd() < .5 ? 'rgba(3,10,70,.3)' : 'rgba(90,235,255,.32)'; g.lineWidth = .005;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      for (let i = 1; i <= last; i++) {
        const aqua = '#7df3f2', pale = '#d9fffb';
        if (isFore) {
          const tip = i < 5, w = i / last;
          patch(i, .9, .6, .1, navy);
          if (!tip) patch(i, .62, .34, .07, under ? '#25c8f2' : '#19b9f0');
          patch(i, .73, .3, .042, ink);
          if (i > 1) patch(i, .73, tip ? .24 : .17, tip ? .034 : .022, '#ff5a0a');   // orange spots
          patch(i, .845, .34, .03 + w * .012, tip ? '#fff' : pale);
          for (const e of [-.22, .22]) patch(i, .945, .15, .019, '#fff', e);
        } else {
          patch(i, .56, .4, .1, under ? '#2fc4f0' : '#4fe4f4'); patch(i, .56, .22, .07, under ? '#8feaf6' : '#b5fbfa');
          patch(i, .84, .62, .115, navy);
          patch(i, .725, .4, .05, ink);
          if (under) patch(i, .715, .27, .04, '#ff4d0d');
          patch(i, .84, .38, .036, aqua); patch(i, .845, .24, .022, pale);
          for (const e of [-.23, .23]) patch(i, .94, .18, .024, i % 2 ? aqua : pale, e);
        }
      }
      if (under) for (const [k, w] of [[.35, .032], [.72, .04], [1.12, .03]]) { const x = root[0] + (hub[0] - root[0]) * k, y = root[1] + (hub[1] - root[1]) * k; dot(x, y, w * 1.5, ink); dot(x, y, w, '#ff4d0d'); }
      const vein = (a, m, b, wd) => { g.strokeStyle = ink; g.lineWidth = wd; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...m, ...b); g.stroke(); };
      vein(root, c1, c2, .018); vein(root, c4, c3, .018); vein(c2, hub, c3, .014);
      spec.ends.forEach((e, i) => { const a = starts[i]; vein(a, [(a[0] + e[0]) / 2 + (hub[1] - a[1]) * .1, (a[1] + e[1]) / 2 + (a[0] - root[0]) * .05], e, .015); });
      band(.985, .012, ink);
      g.strokeStyle = ink; g.lineWidth = .04; outline(); g.stroke();
      g.restore();
      return g.getImageData(0, 0, w, h).data;
    };
    return { w, h, S, X0, top, bottom, over: paint(false), under: paint(true), isFore };
  }

  /* ---------- Colours ----------
     The same painted wing, recoloured: ramp runs from the darkest markings to the palest dots, spot is for the orange patches. */
  static COLOURS = {
    monarch: { ramp: [[26, 10, 6], [54, 18, 6], [226, 84, 6], [255, 150, 24], [255, 214, 120], [255, 250, 235]], spot: [255, 226, 90], body: [[16, 9, 6], [44, 24, 14], [190, 120, 60]] },
    lemon: { ramp: [[34, 24, 4], [70, 48, 4], [238, 176, 0], [255, 222, 30], [255, 242, 130], [255, 255, 240]], spot: [235, 60, 30], body: [[24, 18, 6], [62, 46, 12], [200, 170, 70]] },
    rose: { ramp: [[40, 4, 26], [84, 6, 52], [222, 22, 116], [255, 92, 166], [255, 176, 212], [255, 244, 250]], spot: [255, 206, 60], body: [[26, 6, 20], [66, 16, 48], [200, 100, 150]] },
    leaf: { ramp: [[4, 28, 14], [6, 58, 28], [10, 146, 62], [70, 214, 84], [186, 246, 130], [246, 255, 230]], spot: [255, 176, 20], body: [[6, 20, 12], [16, 50, 28], [90, 170, 90]] },
    violet: { ramp: [[24, 6, 44], [52, 12, 92], [122, 38, 208], [172, 98, 250], [216, 174, 255], [250, 242, 255]], spot: [255, 120, 60], body: [[18, 8, 34], [46, 22, 80], [150, 110, 200]] },
    ruby: { ramp: [[36, 4, 6], [78, 6, 10], [206, 18, 24], [250, 66, 46], [255, 160, 110], [255, 244, 230]], spot: [255, 214, 70], body: [[24, 6, 8], [62, 14, 18], [190, 80, 70]] },
    pearl: { ramp: [[30, 28, 40], [66, 60, 82], [206, 196, 214], [238, 230, 240], [252, 246, 250], [255, 255, 255]], spot: [255, 120, 30], body: [[24, 22, 30], [64, 58, 76], [170, 160, 180]] }
  };
  coat(name) {
    this.coats ??= {}; if (this.coats[name]) return this.coats[name];
    const c = AsciiButterfly.COLOURS[name]; if (!c) return this.coats[name] = { fore: this.fore, hind: this.hind, body: [[4, 6, 24], [8, 18, 48], [40, 120, 150]], shine: [.5, .9, 1], turn: [0, .6, 1], haze: [96, 120, 160] };
    const at = [0, .1, .25, .48, .78, 1], dye = d => { const o = new Uint8ClampedArray(d); for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r > b + 24 && r > g) { const k = Math.min(1, r / 235); for (let q = 0; q < 3; q++) o[i + q] = c.spot[q] * k; continue; }
      const t = Math.min(1, (r * .2 + g * .55 + b * .25) / 250); let n = 0; while (n < 4 && t > at[n + 1]) n++; const k = (t - at[n]) / (at[n + 1] - at[n]); for (let q = 0; q < 3; q++) o[i + q] = c.ramp[n][q] + (c.ramp[n + 1][q] - c.ramp[n][q]) * k; } return o; };
    const wing = t => ({ ...t, over: dye(t.over), under: dye(t.under) }), m = c.ramp[3], top = Math.max(...m);
    return this.coats[name] = { fore: wing(this.fore), hind: wing(this.hind), body: c.body, shine: [1, .95, .85], turn: m.map(v => v / top * .7), haze: [130, 130, 140] };
  }

  /* ---------- Size and glyph shapes ---------- */
  resize(cssW, cssH, dpr, em) {
    const c = this.canvas; this.dpr = dpr;
    c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr);
    this.ch = Math.max(5, Math.round(em * dpr)); this.cw = Math.max(3, Math.round(em * dpr * .6));
    this.cols = Math.ceil(c.width / this.cw); this.rows = Math.ceil(c.height / this.ch);
    this.bw = this.cols * 4; this.bh = this.rows * 6;
    const n = this.bw * this.bh;
    this.depth = new Float32Array(n); this.ink = new Float32Array(n); this.rgb = new Uint8Array(n * 3);
    this.depth.fill(-1e9); this.used = []; this.sun = [-.38, .6, .7]; this.power = 1; this.dz = 0; this.fog = 0; this.mean = new Float32Array(this.cols * this.rows).fill(-1e9);
    this.cells = new Uint8Array(this.cols * this.rows * 4); this.tint = new Uint8Array(this.cols * this.rows * 4);
    this.buildGlyphs();
  }
  buildGlyphs() {
    const { cw, ch, chars } = this, a = document.createElement('canvas');
    a.width = cw * 95; a.height = ch;
    const g = a.getContext('2d', { willReadFrequently: true });
    g.font = this.font.replace('{}', ch); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    chars.forEach((t, i) => { g.save(); g.beginPath(); g.rect(i * cw, 0, cw, ch); g.clip(); g.fillText(t, (i + .5) * cw, ch * .79); g.restore(); });
    this.atlas = a;
    // Ink in six regions (2 x 3) of every glyph, measured at a size where shape is clear.
    const W = 24, H = 42, m = document.createElement('canvas'); m.width = W; m.height = H;
    const k = m.getContext('2d', { willReadFrequently: true }); k.font = this.font.replace('{}', 40); k.textAlign = 'center';
    const raw = chars.map(t => {
      k.clearRect(0, 0, W, H); k.fillText(t, W / 2, H * .79);
      const d = k.getImageData(0, 0, W, H).data, v = [0, 0, 0, 0, 0, 0];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[(y / 14 | 0) * 2 + (x / 12 | 0)] += d[(y * W + x) * 4 + 3];
      return v;
    });
    const peak = Math.max(...raw.flat()) * .86;
    this.shapes = raw.map(v => v.map(x => Math.min(1, x / peak)));
    this.lut = new Uint8Array(8 ** 6 * 4).fill(255);
    if (this.gl) this.uploadAtlas();
  }
  match(key) {
    let k = key; const v = [0, 0, 0, 0, 0, 0];
    for (let i = 5; i >= 0; i--) { v[i] = (k & 7) / 7; k >>= 3; }
    const d = this.shapes.map((s, i) => { let e = 0; for (let j = 0; j < 6; j++) e += (s[j] - v[j]) ** 2; return [e, i]; }).sort((a, b) => a[0] - b[0]);
    const near = d.filter(q => q[0] <= d[0][0] * 1.35 + .035).slice(0, 4);   // equally good glyphs, for variety
    for (let n = 0; n < 4; n++) this.lut[key * 4 + n] = near[n % near.length][1];
  }

  /* ---------- 3D ---------- */
  project(x, y, z) {
    const m = this.m, c = this.c; x -= c[0]; y -= c[1]; z -= c[2];
    const X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z, Z = m[6] * x + m[7] * y + m[8] * z, f = this.unit / (1 - Z / 3.9);
    return [this.ox + X * f * 4 / this.cw, this.oy - Y * f * 6 / this.ch, Z];
  }
  put(i, z, r, g, b, ink) { this.depth[i] = z; this.ink[i] = ink; i *= 3; this.rgb[i] = r; this.rgb[i + 1] = g; this.rgb[i + 2] = b; }

  // One wing: a bent sheet, textured on both sides.
  wing(tex, side, angle, bend, sweep) {
    const NX = 16, NY = 9, P = [], cs = Math.cos(sweep), sn = Math.sin(sweep), W = tex.w / tex.S, H = tex.top - tex.bottom;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const u = i / NX, v = j / NY, a = u * W - tex.X0, b = tex.top - v * H;
      const x = a * cs - b * sn, y = a * sn + b * cs, t = angle + bend * x * x;
      const lift = .085 * Math.sin(Math.min(1, Math.max(0, x)) * 3) + .012 * Math.sin(y * 9 + x * 4) * x - (tex.isFore ? 0 : .016);
      const q = this.project(side * (.05 + x * Math.cos(t) - lift * Math.sin(t)), y + .05, .05 + x * Math.sin(t) + lift * Math.cos(t));
      q.push(u * (tex.w - 1), v * (tex.h - 1), 0, 0, 0); P.push(q);
    }
    const px = this.cw / 4 / this.unit, py = this.ch / 6 / this.unit, at = (i, j) => P[j * (NX + 1) + i];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const a = at(Math.max(0, i - 1), j), b = at(Math.min(NX, i + 1), j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(NY, j + 1)), q = at(i, j);
      const ax = (b[0] - a[0]) * px, ay = (a[1] - b[1]) * py, az = b[2] - a[2], bx = (d[0] - c[0]) * px, by = (c[1] - d[1]) * py, bz = d[2] - c[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = (nz < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1); q[5] = nx * l; q[6] = ny * l; q[7] = nz * l;
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      this.tri(P[a], P[a + 1], P[a + NX + 1], tex, side); this.tri(P[a + 1], P[a + NX + 2], P[a + NX + 1], tex, side);
    }
  }
  tri(A, B, C, tex, side) {
    const { bw, bh, depth } = this, area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (Math.abs(area) < 1e-4) return;
    const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))), x1 = Math.min(bw - 1, Math.floor(Math.max(A[0], B[0], C[0])));
    const y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))), y1 = Math.min(bh - 1, Math.floor(Math.max(A[1], B[1], C[1])));
    const over = area * side > 0, d = over ? tex.over : tex.under;
    const [lx, ly, lz] = this.sun, power = this.power, dz = this.dz, fog = this.fog, { shine: S, turn: V, haze: F } = this.skin;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w1 = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, w2 = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
      if (w1 < -.001 || w2 < -.001 || w1 + w2 > 1.001) continue;
      const i = y * bw + x, z = A[2] + w1 * (B[2] - A[2]) + w2 * (C[2] - A[2]);
      if (z + dz <= depth[i]) continue;
      const t = (((A[4] + w1 * (B[4] - A[4]) + w2 * (C[4] - A[4])) | 0) * tex.w + ((A[3] + w1 * (B[3] - A[3]) + w2 * (C[3] - A[3])) | 0)) * 4;
      if (!(d[t + 3] > 127)) continue;
      // Light rolls over the bent wing; the part nearer to us is brighter than the part further off.
      const w0 = 1 - w1 - w2, nx = A[5] * w0 + B[5] * w1 + C[5] * w2, ny = A[6] * w0 + B[6] * w1 + C[6] * w2, nz = A[7] * w0 + B[7] * w1 + C[7] * w2;
      const lit = Math.max(0, nx * lx + ny * ly + nz * lz), near = z < -.9 ? .68 : z > .7 ? 1.2 : .977 + z * .325, shade = (.5 + 1.05 * lit * lit + .12 * Math.max(0, -ny)) * near * power * (over ? 1 : .86);
      let h = nx * lx * .5 + ny * ly * .5 + nz * (lz + 1) * .5; h = Math.max(0, h) / .9; h *= h; h *= h; h *= h; const sheen = (h * h * 80 + h * 16) * power * (over ? 1 : .55), turn = (1 - Math.abs(nz)) * 26 * shade;
      const mix = (c, f) => { const v = c + (f - c) * fog; return v > 255 ? 255 : v; };
      const r = mix(d[t] * shade + sheen * S[0] + turn * V[0], F[0]), g = mix(d[t + 1] * shade + sheen * S[1] + turn * V[1], F[1]), b = mix(d[t + 2] * (.2 + .8 * shade) + sheen * S[2] + turn * V[2], F[2]);
      this.put(i, z + dz, r, g, b, 1.12 - (r * .36 + g * .5 + b * .14) / 240);
    }
  }
  // A lit ball. Body, eyes, legs and antennae are all chains of these.
  ball(x, y, z, r, col, grain = 0, squash = 1) {
    const [sx, sy, sz] = this.project(x, y, z), { bw, bh, depth } = this, f = this.unit / (1 - sz / 3.9);
    const rx = Math.max(.75, r * f * 4 / this.cw), ry = Math.max(.75, r * f * 6 / this.ch) * squash;
    for (let Y = Math.max(0, Math.ceil(sy - ry)); Y <= Math.min(bh - 1, sy + ry); Y++) for (let X = Math.max(0, Math.ceil(sx - rx)); X <= Math.min(bw - 1, sx + rx); X++) {
      const a = (X - sx) / rx, b = (Y - sy) / ry, q = a * a + b * b; if (q > 1) continue;
      const n = Math.sqrt(1 - q), Z = sz + n * r, i = Y * bw + X; if (Z + this.dz <= depth[i]) continue;
      const l = Math.pow(Math.max(0, a * this.sun[0] - b * this.sun[1] + n * this.sun[2]), 1.6) * 1.5 * this.power, hair = grain * (((X * 73 ^ Y * 151) & 15) / 15 - .5);
      this.put(i, Z + this.dz, Math.min(255, col[0] + l * this.glint[0]), col[1] + l * this.glint[1], Math.min(255, col[2] + l * this.glint[2]), 1.02 - l * .5 + hair);
    }
  }
  static curve3(P, n) {
    const out = [];
    for (let i = 0; i + 3 < P.length; i += 3) for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; out.push([0, 1, 2].map(j => u * u * u * P[i][j] + 3 * u * u * t * P[i + 1][j] + 3 * u * t * t * P[i + 2][j] + t * t * t * P[i + 3][j])); }
    return out;
  }
  // legs: 0 tucked for flight, 1 standing. walk: step phase. gait: 0 still, 1 stepping.
  body(time, legs = 1, walk = 0, gait = 0) {
    const [dark, mid, pale] = this.skin.body, glint = dark[2] > dark[0] ? [44, 66, 84] : [84, 66, 50]; this.glint = glint;
    for (let i = 0; i <= 40; i++) {            // abdomen, in segments
      const k = i / 40, seg = (k * 8) % 1, r = .086 * Math.pow(Math.sin(Math.PI * (.14 + .86 * (1 - k)) * .62 + .08), .8) * (1 - .55 * k * k) * (1 - .13 * Math.pow(Math.abs(seg - .5) * 2, 4));
      this.ball(0, -.1 - k * .56, .01 - k * k * .07 + Math.sin(time * 2) * .008 * k, r, seg < .22 ? pale : k > .9 ? dark : mid, .3);
    }
    for (let i = 0; i <= 26; i++) {            // furry thorax
      const k = i / 26, r = .068 + .066 * Math.sin(Math.PI * (.12 + k * .8));
      this.ball(0, -.11 + k * .36, .02, r, i % 9 < 2 ? mid : dark, .55);
    }
    this.ball(0, .3, .02, .08, dark, .4);
    for (const s of [-1, 1]) {
      this.ball(s * .055, .325, .035, .047, [20, 24, 70]); this.ball(s * .072, .345, .062, .015, [235, 245, 255]);
      const sway = Math.sin(time * 1.7 + s) * .025;
      const ant = AsciiButterfly.curve3([[s * .025, .35, .06], [s * .07, .56, .16], [s * .2, .78, .22 + sway], [s * .36 + sway, .98, .2 + sway]], 36);
      ant.forEach((p, i) => this.ball(...p, i > 31 ? .012 + .012 * Math.sin((i - 31) / 5 * 2.4) : .0085, dark));
      this.ball(s * .022, .372, -.012, .02, mid);           // palps
      [[.17, .2, .3], [.06, .02, .02], [-.05, -.16, -.26]].forEach(([y, k, f], j) => {
        AsciiButterfly.curve3([[s * .04, y, -.05], [s * .16, y + (k - y) * .3, -.02], [s * .2, k, -.1], [s * .17, k, -.2], [s * .16, k, -.26], [s * .17, f, -.33], [s * .2, f + (j ? -.04 : .05), -.37]], 10)
          .forEach((p, i) => {
            const far = i / 21, step = walk + ((j % 2 ? 1 : 0) + (s > 0 ? 1 : 0)) * Math.PI;   // three feet down at a time
            const y = p[1] - (1 - legs) * far * .3 + gait * far * .075 * Math.sin(step), z = -.05 + (p[2] + .05) * (.25 + .75 * legs) + gait * far * .06 * Math.max(0, Math.cos(step));
            this.ball(p[0], y, z, 0.0135 - i * .0003, dark);
          });
      });
    }
    for (let i = 0; i < 24; i++) { const a = i / 24 * 13, r = .052 * (1 - i / 30); this.ball(0, .385 + Math.cos(a + 1.6) * r, -.05 + Math.sin(a + 1.6) * r, .006, dark); }  // coiled tongue
  }

  clear() {
    const { bw, cols, depth, cells, tint, mean } = this;
    for (const [x0, y0, x1, y1] of this.used) for (let y = y0; y <= y1; y++) { for (let k = 0; k < 6; k++) { const o = (y * 6 + k) * bw; depth.fill(-1e9, o + x0 * 4, o + x1 * 4 + 4); } const o = y * cols; cells.fill(0, (o + x0) * 4, (o + x1) * 4 + 4); tint.fill(0, (o + x0) * 4, (o + x1) * 4 + 4); mean.fill(-1e9, o + x0, o + x1 + 1); }
    this.used = [];
  }
  /* pose: { m: 3x3 view rotation (rows), centre, x, y, unit (css px), wing, lag, time, legs, walk, gait,
     deep: how far behind the others (same length as unit), fog: 0 to 1 for distance } */
  add(p) {
    const u = p.unit * this.dpr, r = u * 1.95, X = p.x * this.dpr, Y = p.y * this.dpr, c = [Math.max(0, (X - r) / this.cw | 0), Math.max(0, (Y - r) / this.ch | 0), Math.min(this.cols - 1, (X + r) / this.cw | 0), Math.min(this.rows - 1, (Y + r) / this.ch | 0)];
    if (X + r < 0 || Y + r < 0 || c[2] < c[0] || c[3] < c[1]) return; this.used.push(c);
    this.skin = this.coat(p.coat || 'blue'); this.m = p.m; this.c = p.centre; this.unit = u; this.dz = -(p.deep || 0); this.fog = p.fog || 0; this.ox = X * 4 / this.cw; this.oy = Y * 6 / this.ch;
    for (const s of [-1, 1]) {
      this.wing(this.skin.hind, s, p.wing * .94 - p.lag * .06, -p.lag * .16, -.02);
      this.wing(this.skin.fore, s, p.wing, -p.lag * .2, .03);
    }
    this.body(p.time, p.legs, p.walk, p.gait);
  }
  show() { this.box = [this.cols, this.rows, -1, -1]; for (const u of this.used) this.toMean(u); for (const u of this.used) this.toCells(u); this.paintCells(); }
  // Mean depth of each character, so a character just behind something can be darkened: wing over wing, wing over body.
  toMean([x0, y0, x1, y1]) {
    const { cols, bw, depth, mean } = this;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { let m = -1e9; const o = cy * 6 * bw + cx * 4; for (const k of [1, bw * 2 + 2, bw * 3 + 1, bw * 5 + 2]) if (depth[o + k] > m) m = depth[o + k]; mean[cy * cols + cx] = m; }
  }
  toCells([X0, Y0, X1, Y1]) {
    const { cols, rows, bw, depth, ink, rgb, cells, tint, lut, box, mean } = this, v = [0, 0, 0, 0, 0, 0];     // box: cells in use
    for (let cy = Y0; cy <= Y1; cy++) for (let cx = X0; cx <= X1; cx++) {
      const o = (cy * cols + cx) * 4; let r = 0, g = 0, b = 0, sum = 0, top = 0, full = 0;
      for (let q = 0; q < 6; q++) {
        let s = 0; const bx = cx * 4 + (q & 1) * 2, by = cy * 6 + (q >> 1) * 2;
        for (let k = 0; k < 4; k++) {
          const i = (by + (k >> 1)) * bw + bx + (k & 1); if (depth[i] < -1e8) continue; full++;
          const t = Math.min(1, Math.max(.0, ink[i])); s += t; r += rgb[i * 3] * t; g += rgb[i * 3 + 1] * t; b += rgb[i * 3 + 2] * t; sum += t;
        }
        v[q] = s / 4; if (v[q] > top) top = v[q];
      }
      if (top < .04) { cells[o + 3] = tint[o + 3] = 0; continue; }
      if (cx < box[0]) box[0] = cx; if (cx > box[2]) box[2] = cx; if (cy < box[1]) box[1] = cy; if (cy > box[3]) box[3] = cy;
      let key = 0;                              // sharpen inside the cell, then look up
      for (let q = 0; q < 6; q++) key = key << 3 | Math.round(Math.min(1, Math.pow(v[q] / top, 1.5) * top) * 7);
      key = key * 4 + ((cx * 7 + cy * 13 + (cx * cy >> 2)) & 3);
      if (lut[key] === 255) this.match(key >> 2);
      const id = lut[key];
      // Characters take a deeper, richer version of the colour. Fully covered cells also get a
      // lighter version of the same hue behind them, so the white page cannot wash them out.
      let dim = 1; { const me = mean[cy * cols + cx]; for (const [ax, ay, w] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-2, -1, .6], [2, -1, .6], [0, -2, .7]]) { const X = cx + ax, Y = cy + ay; if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue; const gap = mean[Y * cols + X] - me; if (gap > .13) dim = Math.min(dim, 1 - w * Math.min(.52, gap * .9)); } }
      sum /= dim; r /= sum; g /= sum; b /= sum; const m = (r + g + b) / 3, hi = Math.max(r, g, b, 1), up = Math.pow(255 / hi, .09);       // hardly lifted, so light and shade stay visible
      const rich = c => Math.max(0, Math.min(255, (m + (c - m) * 1.45) * .92));
      cells[o] = rich(r); cells[o + 1] = rich(g); cells[o + 2] = rich(b); cells[o + 3] = id;
      const lit = c => Math.max(0, Math.min(255, (m + (c - m) * 1.25) * up)); tint[o] = lit(r); tint[o + 1] = lit(g); tint[o + 2] = lit(b); tint[o + 3] = full > 22 ? this.pop * 255 : 0;
      if (full > 22) {                         // keep the letters readable against their tint
        const lum = tint[o] * .3 + tint[o + 1] * .55 + tint[o + 2] * .15;
        for (let q = 0; q < 3; q++) cells[o + q] = lum < 58 ? Math.min(255, tint[o + q] * 1.3 + 64 * tint[o + q] / Math.max(tint[o], tint[o + 1], tint[o + 2], 1)) : tint[o + q] * (lum > 170 ? .5 : .3);
      }
    }
  }

  /* ---------- Output ---------- */
  initGL() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; precision highp int; uniform sampler2D cells, atlas, tint; uniform ivec2 cell; uniform int height; out vec4 o;
      void main(){ ivec2 p=ivec2(int(gl_FragCoord.x), height-1-int(gl_FragCoord.y)); ivec2 c=p/cell; vec4 t=texelFetch(cells,c,0);
        int id=int(t.a*255.+.5); float a=texelFetch(atlas,ivec2(id*cell.x,0)+p-c*cell,0).a; vec4 k=texelFetch(tint,c,0); o=vec4(mix(k.rgb*k.a,t.rgb,a), k.a+a-k.a*a); }`));
    gl.linkProgram(p); gl.useProgram(p);
    this.tex = [0, 1, 2].map(i => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; });
    gl.uniform1i(gl.getUniformLocation(p, 'cells'), 0); gl.uniform1i(gl.getUniformLocation(p, 'atlas'), 1); gl.uniform1i(gl.getUniformLocation(p, 'tint'), 2);
  }
  uploadAtlas() {
    const gl = this.gl; gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas);
    gl.uniform2i(gl.getUniformLocation(this.prog, 'cell'), this.cw, this.ch); gl.uniform1i(gl.getUniformLocation(this.prog, 'height'), this.canvas.height);
  }
  paintCells() {
    const { cols, rows, cells, cw, ch } = this;
    if (this.gl) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, cells); gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.tint); gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    const g = this.g; g.clearRect(0, 0, this.canvas.width, this.canvas.height); g.font = this.font.replace('{}', ch); g.textAlign = 'center';
    for (let i = 0; i < cols * rows; i++) { const o = i * 4, id = cells[o + 3]; if (this.tint[o + 3]) { const k = this.tint; g.fillStyle = `rgba(${k[o]},${k[o + 1]},${k[o + 2]},${k[o + 3] / 255})`; g.fillRect((i % cols) * cw, (i / cols | 0) * ch, cw, ch); } if (!id) continue; g.fillStyle = `rgb(${cells[o]},${cells[o + 1]},${cells[o + 2]})`; g.fillText(this.chars[id], (i % cols + .5) * cw, ((i / cols | 0) + .79) * ch); }
  }
}
