/* Turns tracked points on a hand (21) and a body (33) into signs and places to sit.
   Points arrive in picture units. w = the same hand in metres, which does not change with distance or tilt. */
'use strict';
function readFingers(p, w) {
  const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], len = v => Math.hypot(...v), dot = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b) || 1);
  const straight = m => dot(sub(w[m + 1], w[m]), sub(w[m + 3], w[m + 1])) > .5 && len(sub(w[m + 3], w[0])) > len(sub(w[m + 1], w[0])) * .95;
  const up = [5, 9, 13, 17].map(straight), count = up.filter(Boolean).length, size = len(sub(w[9], w[0])), d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const palm = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + p[i].x / 5, y: s.y + p[i].y / 5 }), { x: 0, y: 0 }); palm.r = Math.max(d2(p[0], p[9]) * .42, d2(p[5], p[17]) * .5);
  const palmLen = palm.r / .42, out = { count, palm, open: count >= 3, sign: null, fist: count === 0 && len(sub(w[12], w[0])) < size * 1.35 };
  const pinch = len(sub(w[4], w[8])) < size * .42, far = count >= 3 ? 12 : 9, ax = p[far].x - p[0].x, ay = p[far].y - p[0].y;

  if (pinch && [1, 2, 3].filter(i => up[i]).length >= 2) {
    const loop = [2, 3, 4, 8, 7, 6, 5].map(i => p[i]), x = loop.reduce((s, q) => s + q.x, 0) / 7, y = loop.reduce((s, q) => s + q.y, 0) / 7; let r = 1e9;
    loop.forEach((a, i) => { const b = loop[(i + 1) % 7], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); r = Math.min(r, Math.hypot(a.x + dx * t - x, a.y + dy * t - y)); });
    out.sign = 'ring'; out.hole = { x, y, r: Math.max(8, r - palmLen * .06) };
  } else if (up[0] && up[1] && !up[2] && !up[3]) out.sign = 'loop';
  else if (count >= 3 && Math.abs(ax) < Math.abs(ay) * 1.2) out.sign = ay < 0 && Math.abs(ax) < Math.abs(ay) * .8 ? 'play' : null;      // slanted, as in folded arms, means nothing
  else if (up[0] && (count === 1 || count >= 3)) out.sign = 'land';
  if (up[0]) {                             // where feet go: the very tip if it points up, or the top of the finger if it lies flat
    const t = p[8], d = p[7], k = p[6], dx = t.x - k.x, dy = t.y - k.y;
    out.perch = -dy > Math.abs(dx) * .9 ? { x: t.x + (t.x - d.x) * .4, y: t.y + (t.y - d.y) * .4 } : { x: t.x + (d.x - t.x) * .45, y: t.y + (d.y - t.y) * .45 - palmLen * .1 };
  }
  return out;
}
function createBody() {
  let last = null, sign = null, next = null, held = 0, other = 0, lost = 9, perch = null, hole = null, calm = 0, pace = 0, over = 9, shut = 0, open = 0, caught = false, gone = 0, person = null, away = 9;
  const mix = (a, b, k) => a + (b - a) * k, k = (dt, r) => 1 - Math.exp(-dt * r);
  // Steady when still, quick when moving.
  const follow = (a, b, dt, unit) => { if (!a) return { ...b }; const d = Math.hypot(b.x - a.x, b.y - a.y) / unit, q = k(dt, 7 + Math.min(60, d * 260)), o = { x: mix(a.x, b.x, q), y: mix(a.y, b.y, q) }; if (b.r) o.r = mix(a.r || b.r, b.r, k(dt, 8)); return o; };
  return {
    raw: [], reset() { last = sign = next = perch = hole = person = null; caught = false; lost = away = over = 9; held = other = calm = pace = shut = open = gone = 0; },
    // list: [{ p, w }]. bug: { x, y, u, free }. W: picture width
    hands(dt, list, bug, W) {
      const all = this.raw = list.map(h => ({ ...readFingers(h.p, h.w), p: h.p }));
      let now = null; if (all.length) { const score = h => (last ? -Math.hypot(h.palm.x - last.x, h.palm.y - last.y) / W * 3 : 0) + (h.sign ? .8 : 0) + h.palm.r / W * 2; now = all.reduce((a, h) => score(h) > score(a) ? h : a); }
      if (now) { if (last && Math.hypot(now.palm.x - last.x, now.palm.y - last.y) > W * .3) perch = hole = null; lost = 0; last = follow(last && Math.hypot(now.palm.x - last.x, now.palm.y - last.y) < W * .3 ? last : null, now.palm, dt, W); } else lost += dt;
      const s = now ? now.sign : lost < .3 ? sign : null;
      if (s === sign) { held += dt; other = 0; next = null; } else { if (s !== next) { next = s; other = 0; } other += dt; if (other > (s ? .18 : .3)) { sign = s; held = other; next = null; calm = 0; hole = null; } }
      if (now && now.perch) { const jump = perch ? Math.hypot(now.perch.x - perch.x, now.perch.y - perch.y) / dt / W : 0; pace = mix(pace, Math.min(jump, 3), k(dt, 6)); calm = pace < .35 ? calm + dt : Math.max(0, calm - dt * 2); perch = follow(perch, now.perch, dt, W); }
      if (now && now.hole) hole = follow(hole, now.hole, dt, W);
      const near = !!last && bug.free && Math.hypot(bug.x - last.x, bug.y - last.y) < Math.max(last.r * 2.4, bug.u * 1.2), wide = !!now && now.count >= 3 && now.sign !== 'ring';
      if (!caught) { over = wide && near ? 0 : over + dt; shut = now && now.fist ? shut + dt : 0; if (over < 1 && shut > .1) { caught = true; open = gone = 0; } }
      else { open = now && now.count >= 3 ? open + dt : now && now.count ? open + dt * .35 : 0; gone = now ? 0 : gone + dt; if (open > .12 || gone > 2.5) { caught = false; over = 9; shut = 0; } }
      if (!last || (lost > .5 && !caught)) return null;
      return { sign: caught || (sign === 'play' && held > 25) ? null : sign, held, calm, caught, over: wide && near, palm: last, perch, hole, tight: true };
    },
    // p: 33 body points { x, y, v }, or null
    you(dt, p, W, H) {
      const ok = i => p[i].v > .55; if (!p || !(ok(0) && (ok(7) || ok(8) || (ok(2) && ok(5))))) { away += dt; if (away > .8) person = null; return person; }
      away = 0; const eyes = Math.hypot(p[2].x - p[5].x, p[2].y - p[5].y), ears = Math.hypot(p[7].x - p[8].x, p[7].y - p[8].y), sh = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y), w = Math.max(ears, eyes * 2.1, ok(11) && ok(12) ? sh * .33 : 0);
      const cx = (p[7].x + p[8].x) / 2, cy = (p[7].y + p[8].y) / 2; let ux = 0, uy = -1; { const ex = p[5].x - p[2].x, ey = p[5].y - p[2].y, l = Math.hypot(ex, ey) || 1, t = ex < 0 ? -1 : 1; if (eyes > w * .25) { ux = ey / l * t; uy = -ex / l * t; } }
      const inside = q => q.x > 0 && q.x < W && q.y > 0 && q.y < H, seat = [{ x: cx + ux * w * .95, y: cy + uy * w * .95 }, ...[11, 12].map(i => ok(i) ? { x: p[i].x, y: p[i].y - sh * .1 } : null)].map(q => q && inside(q) ? q : null);
      const was = person || { seats: [] }; person = { ...follow(person, { x: cx, y: cy }, dt, W), w: person ? mix(person.w, w, k(dt, 4)) : w, seats: seat.map((q, i) => q && follow(was.seats[i], q, dt, W)) }; return person;
    }
  };
}
