/* Watches how the picture itself moves, so butterflies can stay where they are in the room while the phone turns,
   and keeps hold of a spot (a table edge, a leaf, a sleeve) so one can sit on it. Works on a small grey copy of each frame. */
'use strict';
function createSteady() {
  const LONG = 384, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); let w = 0, h = 0, now = null, was = null, last = [0, 0]; const marks = new Map();
  const patch = (img, x, y, r, step) => { const o = []; let m = 0; for (let j = -r; j <= r; j += step) for (let i = -r; i <= r; i += step) { const v = img[(y + j) * w + x + i]; o.push(v); m += v; } m /= o.length; let e = 0; for (let k = 0; k < o.length; k++) { o[k] -= m; e += Math.abs(o[k]); } o.rough = e / o.length; return o; };
  const inside = (x, y, r) => x >= r && y >= r && x < w - r && y < h - r;
  // Best place for a patch near x, y: { x, y, miss }, finer than one pixel.
  // pull: how strongly it prefers the expected place, for patches that look the same along an edge.
  function seek(img, t, x, y, r, step, reach, pull = 0) {
    let best = 1e9, bx = 0, by = 0; const S = reach * 2 + 1, all = new Float32Array(S * S).fill(1e9);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const X = x + dx, Y = y + dy; if (!inside(X, Y, r)) continue; let m = 0, n = 0; for (let j = -r; j <= r; j += step) for (let i = -r; i <= r; i += step) { m += img[(Y + j) * w + X + i]; n++; } m /= n;
      let e = 0, k = 0; for (let j = -r; j <= r && e < best * n * 1.6; j += step) for (let i = -r; i <= r; i += step) e += Math.abs(img[(Y + j) * w + X + i] - m - t[k++]); e = e / n + pull * (Math.abs(dx) + Math.abs(dy)); all[(dy + reach) * S + dx + reach] = e; if (e < best) { best = e; bx = dx; by = dy; }
    }
    const at = (i, j) => Math.abs(i) > reach || Math.abs(j) > reach ? 1e9 : all[(j + reach) * S + i + reach], sub = (a, b, d) => a > 1e8 || d > 1e8 || a + d - 2 * b < .01 ? 0 : Math.max(-.5, Math.min(.5, (a - d) / (2 * (a + d - 2 * b))));
    return { x: x + bx + sub(at(bx - 1, by), best, at(bx + 1, by)), y: y + by + sub(at(bx, by - 1), best, at(bx, by + 1)), miss: best };
  }
  return {
    marks, reset() { now = was = null; marks.clear(); last = [0, 0]; },
    // frame: a canvas. Returns how far the whole view moved since the last one, as a share of the frame's width and height.
    step(frame, whole) {
      const k = LONG / Math.max(frame.width, frame.height), W = Math.round(frame.width * k), H = Math.round(frame.height * k); if (W !== w || H !== h) { w = c.width = W; h = c.height = H; this.reset(); }
      g.drawImage(frame, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; was = now; now = new Uint8Array(w * h); for (let i = 0; i < now.length; i++) now[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; if (!was) return [0, 0];
      let mx = 0, my = 0;
      if (whole) { const X = [], Y = [], px = Math.round(last[0]), py = Math.round(last[1]); for (let j = 1; j <= 5; j++) for (let i = 1; i <= 4; i++) { const x = Math.round(w * i / 5), y = Math.round(h * j / 6), t = patch(was, x, y, 8, 2); if (t.rough < 5 || !inside(x + px, y + py, 8)) continue; const f = seek(now, t, x + px, y + py, 8, 2, 9); if (f.miss < t.rough * .7) { X.push(f.x - x); Y.push(f.y - y); } }
        if (X.length >= 4) { const mid = a => a.sort((p, q) => p - q)[a.length >> 1]; mx = mid(X); my = mid(Y); } last = [mx, my]; }
      for (const [key, m] of marks) {
        const x = Math.round(m.x + mx + m.vx), y = Math.round(m.y + my + m.vy); if (!inside(x, y, 9)) { m.lost += 1; m.x += mx; m.y += my; if (m.lost > 12) marks.delete(key); continue; }
        if (m.t.rough < 4) { m.x += mx; m.y += my; continue; }                    // a bare wall: nothing to hold on to, so go with the view
        const f = seek(now, m.t, x, y, 8, 1, 7, .35); if (f.miss < Math.max(7, m.t.rough * .75)) { m.vx = (f.x - m.x - mx) * .5; m.vy = (f.y - m.y - my) * .5; m.x = f.x; m.y = f.y; m.lost = 0; if (++m.age % 12 === 0 && inside(Math.round(m.x), Math.round(m.y), 9) && Math.abs(f.x - Math.round(f.x)) + Math.abs(f.y - Math.round(f.y)) < .3) m.t = patch(now, Math.round(m.x), Math.round(m.y), 8, 1); }
        else { m.x += mx; m.y += my; m.vx = m.vy = 0; if (++m.lost > 12) marks.delete(key); }
      }
      return [mx / w, my / h];
    },
    // Hold a spot, given as a share of the frame. False if it is too near the edge.
    hold(key, u, v) { if (!now) return false; const x = Math.round(u * w), y = Math.round(v * h); if (!inside(x, y, 10)) return false; marks.set(key, { x, y, vx: 0, vy: 0, lost: 0, age: 0, t: patch(now, x, y, 8, 1) }); return true; },
    at(key) { const m = marks.get(key); return m ? [m.x / w, m.y / h] : null; },
    // Places worth sitting on: the top edges of things. A few, spread out.
    ledges() {
      if (!now) return []; const all = []; for (let y = Math.round(h * .2); y < h * .85; y += 5) for (let x = Math.round(w * .12); x < w * .88; x += 6) { let s = 0, lo = 1e9; for (let i = -8; i <= 8; i += 2) { const e = now[(y + 3) * w + x + i] - now[(y - 3) * w + x + i]; s += e; lo = Math.min(lo, Math.abs(e)); } s = Math.abs(s) / 9; if (s > 22 && lo > 7) all.push([x, y, s]); }
      all.sort((a, b) => b[2] - a[2]); const out = []; for (const a of all) { if (out.every(o => Math.hypot(o[0] - a[0], o[1] - a[1]) > w * .16)) out.push(a); if (out.length > 7) break; } return out.map(o => [o[0] / w, o[1] / h]);
    }
  };
}
