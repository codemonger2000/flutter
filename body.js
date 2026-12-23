/* Turns tracked points on hands (21 each) and a body (33) into signs and places to sit.
   Points arrive in picture units. w = the same hand in metres, which does not change with distance or tilt. */
'use strict';
function readFingers(p, w) {
  const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], len = v => Math.hypot(...v), dot = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b) || 1), gap = (a, b) => len(sub(w[a], w[b]));
  const straight = m => dot(sub(w[m + 1], w[m]), sub(w[m + 3], w[m + 1])) > .5 && gap(m + 3, 0) > gap(m + 1, 0) * .95;
  const up = [5, 9, 13, 17].map(straight), count = up.filter(Boolean).length, size = gap(9, 0), d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const palm = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + p[i].x / 5, y: s.y + p[i].y / 5 }), { x: 0, y: 0 }); palm.r = Math.max(d2(p[0], p[9]) * .42, d2(p[5], p[17]) * .5);
  const palmLen = palm.r / .42, out = { count, up, palm, sign: null, fist: count === 0 && gap(12, 0) < size * 1.35 };
  const pinch = gap(4, 8) < size * .42, far = count >= 3 ? 12 : 9, ax = p[far].x - p[0].x, ay = p[far].y - p[0].y;
  // Thumb well clear of the hand and straight.
  const thumb = gap(4, 5) > size * .55 && gap(4, 9) > size * .62 && dot(sub(w[3], w[2]), sub(w[4], w[3])) > .6;

  if (pinch && [1, 2, 3].filter(i => up[i]).length >= 2 && ay < 0 && Math.abs(ax) < Math.abs(ay) * 1.1) {
    const loop = [2, 3, 4, 8, 7, 6, 5].map(i => p[i]), x = loop.reduce((s, q) => s + q.x, 0) / 7, y = loop.reduce((s, q) => s + q.y, 0) / 7; let r = 1e9;
    loop.forEach((a, i) => { const b = loop[(i + 1) % 7], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); r = Math.min(r, Math.hypot(a.x + dx * t - x, a.y + dy * t - y)); });
    out.sign = 'ring'; out.hole = { x, y, r: Math.max(8, r - palmLen * .06) };
  } else if (up[0] && up[1] && !up[2] && !up[3]) out.sign = 'loop';
  else if (thumb && count === 1 && up[3]) out.sign = 'call';
  else if (thumb && count === 0 && p[4].y < p[3].y && p[3].y < p[2].y && p[4].y < Math.min(p[5].y, p[6].y, p[9].y, p[10].y) - palmLen * .3) { out.sign = 'bye'; out.fist = false; }
  else if (count >= 3 && Math.abs(ax) < Math.abs(ay) * 1.2) out.sign = ay < 0 && Math.abs(ax) < Math.abs(ay) * .8 ? 'play' : null;      // slanted, as in folded arms, means nothing
  else if (up[0] && (count === 1 || (count >= 3 && Math.abs(ax) > Math.abs(ay) * 1.9))) out.sign = 'land';
  // Where feet go: the very tip of a finger that points up, or the top of one that lies flat. The index finger comes first.
  out.spots = [0, 1, 2, 3].filter(i => up[i]).map(i => {
    const m = 5 + i * 4, t = p[m + 3], d = p[m + 2], k = p[m + 1], dx = t.x - k.x, dy = t.y - k.y;
    return { key: 'f' + i, ...(-dy > Math.abs(dx) * .9 ? { x: t.x + (t.x - d.x) * .4, y: t.y + (t.y - d.y) * .4 } : { x: t.x + (d.x - t.x) * .45, y: t.y + (d.y - t.y) * .45 - palmLen * .1 }) };
  });
  if (out.sign === 'land') out.spots = [out.spots[0], { key: 'k', x: p[17].x, y: Math.min(p[17].y, p[18].y) - palmLen * .08 }];
  return out;
}
function createBody() {
  let last = null, sign = null, next = null, held = 0, other = 0, lost = 9, spots = [], hole = null, calm = 0, pace = 0, over = 9, shut = 0, open = 0, caught = false, gone = 0, person = null, away = 9;
  const mix = (a, b, k) => a + (b - a) * k, k = (dt, r) => 1 - Math.exp(-dt * r);
  // Steady when still, quick when moving.
  const follow = (a, b, dt, unit) => { if (!a) return { ...b }; const d = Math.hypot(b.x - a.x, b.y - a.y) / unit, q = k(dt, 9 + Math.min(90, d * 700)), o = { ...b, x: mix(a.x, b.x, q), y: mix(a.y, b.y, q) }; if (b.r) o.r = mix(a.r || b.r, b.r, k(dt, 8)); return o; };
  return {
    raw: [], reset() { last = sign = next = hole = person = null; spots = []; caught = false; lost = away = over = 9; held = other = calm = pace = shut = open = gone = 0; },
    // list: [{ p, w }]. near: distance from the palm to the nearest butterfly that could be caught. W: picture width
    hands(dt, list, near, W) {
      const all = this.raw = list.map(h => ({ ...readFingers(h.p, h.w), p: h.p }));
      let now = null; if (all.length) { const score = h => (last ? -Math.min(.6, Math.hypot(h.palm.x - last.x, h.palm.y - last.y) / W * 3) : 0) + (h.sign ? .8 : 0) + h.palm.r / W * 2; now = all.reduce((a, h) => score(h) > score(a) ? h : a); }
      if (now) { const jump = last ? Math.hypot(now.palm.x - last.x, now.palm.y - last.y) : 0; if (jump > W * .25) { spots = []; hole = null; } lost = 0; const was = last; last = follow(jump < W * .25 ? last : null, now.palm, dt, W); const v = was && jump < W * .25 ? Math.hypot(last.x - was.x, last.y - was.y) / dt / (last.r * 4) : 0; pace = mix(pace, Math.min(v, 9), k(dt, v > pace ? 11 : 4)); } else lost += dt;       // pace: hand-lengths a second
      const s = now ? now.sign : lost < .3 ? sign : null;
      if (s === sign) { held += dt; other = 0; next = null; } else { if (s !== next) { next = s; other = 0; } other += dt; if (other > (!s ? .3 : s === 'land' && now && now.count > 1 ? .4 : .12)) { sign = s; held = other; next = null; calm = 0; hole = null; } }
      calm = pace < 1.2 ? calm + dt : 0;
      if (now) spots = now.spots.map(q => follow(spots.find(o => o.key === q.key), q, dt, W)); if (now && now.hole) hole = follow(hole, now.hole, dt, W);
      const wide = !!now && now.count >= 3 && now.sign !== 'ring', here = !!last && near(last) , was = caught;
      if (!caught) { over = wide && here ? 0 : over + dt; shut = now && now.fist ? shut + dt : 0; if (over < 1 && shut > .1) { caught = true; open = gone = 0; } }
      else { open = now && now.count >= 3 ? open + dt : now && now.count ? open + dt * .35 : 0; gone = now ? 0 : gone + dt; if (open > .12 || gone > 2.5) { caught = false; over = 9; shut = 0; } }
      if (!last || (lost > .5 && !caught)) return null;
      const z = person ? Math.max(.74, Math.min(.98, person.w * .62 / (last.r / .42))) : .9;      // a hand that looks big next to the head is nearer the camera
      return { sign: caught || (sign === 'play' && held > 25) ? null : sign, held, calm, pace, caught, fresh: caught && !was, over: wide && here, palm: last, spots, hole, z };
    },
    // p: 33 body points { x, y, v }, or null
    you(dt, p, W, H) {
      const ok = i => p[i].v > .55; if (!p || !(ok(0) && (ok(7) || ok(8) || (ok(2) && ok(5))))) { away += dt; if (away > .8) person = null; return person; }
      away = 0; const d = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y), eyes = d(2, 5), sh = d(11, 12), w = Math.max(d(7, 8), eyes * 2.1, ok(11) && ok(12) ? sh * .33 : 0);
      const cx = (p[7].x + p[8].x) / 2, cy = (p[7].y + p[8].y) / 2; let ux = 0, uy = -1; { const ex = p[5].x - p[2].x, ey = p[5].y - p[2].y, l = Math.hypot(ex, ey) || 1, t = ex < 0 ? -1 : 1; if (eyes > w * .25) { ux = ey / l * t; uy = -ex / l * t; } }
      const crown = (key, a) => ({ key, x: cx + (ux * Math.cos(a) - uy * Math.sin(a)) * w * .95, y: cy + (ux * Math.sin(a) + uy * Math.cos(a)) * w * .95 }), turned = (p[0].x - cx) / w, seats = [crown('head', 0), crown('lhair', -.62), crown('rhair', .62), { key: 'nose', x: p[0].x, y: p[0].y - w * .04 }];
      for (const i of [7, 8]) { const side = p[i].x < cx ? -1 : 1; if (ok(i) && side * turned < .28) seats.push({ key: side < 0 ? 'lear' : 'rear', side, x: p[i].x + side * w * .05, y: p[i].y - w * .06 }); }
      for (const i of [11, 12]) if (ok(i)) { const side = p[i].x < cx ? -1 : 1; seats.push({ key: side < 0 ? 'lsh' : 'rsh', x: p[i].x - side * sh * .06, y: p[i].y - sh * .115 }); }
      const was = person || { seats: [] }; person = { ...follow(person && { x: person.x, y: person.y }, { x: cx, y: cy }, dt, W), w: person ? mix(person.w, w, k(dt, 4)) : w, seats: seats.filter(q => q.x > 0 && q.x < W && q.y > 0 && q.y < H).map(q => follow(was.seats.find(o => o.key === q.key), q, dt, W)) }; return person;
    }
  };
}
