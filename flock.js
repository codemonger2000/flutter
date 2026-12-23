/* One butterfly, or eight, living in the room with the person on camera.
   x and y are picture units. z is depth: 1 = as far away as the person, less = nearer the camera, more = behind them.
   Size, layer (in front of or behind the person), shadow and haze all follow from z. */
'use strict';
function createFlock(art, onAct = () => {}) {
const mul = (a, b) => [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const slerp = (a, b, k) => { let d = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]; if (d < 0) { b = b.map(v => -v); d = -d; } const o = Math.acos(Math.min(1, d)), n = Math.sin(o); if (n < 1e-4) return a; const p = Math.sin((1 - k) * o) / n, q = Math.sin(k * o) / n, r = a.map((v, i) => v * p + b[i] * q), l = Math.hypot(...r); return r.map(v => v / l); };
const matrix = ([x, y, z, w]) => [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)];
const unitv = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
// Head along d, back towards u. Right, up and towards us are positive.
function aim(d, u) {
  const y = unitv(d), k = u[0]*y[0]+u[1]*y[1]+u[2]*y[2], z = unitv(u.map((c, i) => c - k * y[i])), x = [y[1]*z[2]-y[2]*z[1], y[2]*z[0]-y[0]*z[2], y[0]*z[1]-y[1]*z[0]];
  const t = x[0] + y[1] + z[2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return q;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], ease = k => k * k * (3 - 2 * k);

let W = 1280, H = 720, cap = 59, base = 45, now = 0, dt = .016, home = null, you = null, hand = null, covered = () => 0, party = 0, wave = 0, called = null;
const FRIENDS = 7, bugs = [], seatInfo = new Map();
function make(i) {
  return { i, lead: i === 0, coat: ['blue', 'monarch', 'rose', 'lemon', 'violet', 'leaf', 'ruby', 'pearl'][i], grade: i ? [.86, .8, .95, .74, .9, .82, .78][i - 1] : 1, keen: [1, .95, .9, .3, .95, .85, .25, .9][i] ?? .9,      // two of the friends mostly do their own thing
    x: W * .8, y: H * .25, z: 1.3, vx: 0, vy: 0, vz: 0, u: 20, q: [0, 0, 0, 1], mid: .35, amp: .8, rate: 20, phase: rand(0, 6), legs: 0, hidden: false, back: false, palm: false, act: 'roam', T: 0, m: {}, age: rand(0, 50), join: 1, joinAt: 0, want: {} };
}
bugs.push(make(0));
const lead = bugs[0];
let room = false, ledge = () => null, spots = [];         // room: the back camera, looking away from the user. spots: places held in the picture
function resize(w, h, em, dpr, frame, biggest) {
  const first = !home; W = w; H = h; home = frame || { x: 0, y: 0, w, h }; cap = biggest || W * .046; if (frame) cap = Math.min(cap, frame.w * .098); art.resize(W, H, dpr, em); if (first) Object.assign(lead, { x: W * .62, y: H * .4, z: 1, u: cap * .7 });
}
const go = (b, act, m = {}) => { b.act = act; b.T = 0; b.m = m; if (b.lead) onAct(act); };
let most = 59, zoom = 1;                    // most: the biggest one may be right now
const sizeAt = (b, z) => Math.min(most, base * b.grade / z);
const flap = (b, rate, mid, amp) => { b.want.rate = rate; b.want.mid = mid; b.want.amp = amp; };
const to = (b, x, y, z, speed) => Object.assign(b.want, { x, y, z, speed: speed * base });
const away = b => Math.hypot(b.want.x - b.x, b.want.y - b.y);
// Sit and look about. yaw: 0 faces right, half a turn faces left, a quarter turn faces us.
const pose = (yaw, roll = 0, nose = .16) => aim([Math.cos(yaw), nose, Math.sin(yaw)], [roll, 1, .3]);

/* ---------- Seats on the person ---------- */
const taken = (key, b) => bugs.some(o => o !== b && !o.hidden && o.m.seat === key);
function free(b) {
  if (!you) return null; const s = base, ok = you.seats.filter(q => q.x > s * .8 && q.x < W - s * .8 && q.y > s * 1.1 && q.y < H - s * .3 && !taken(q.key, b) && q.key !== b.last && (seatInfo.get(q.key)?.pace ?? 0) < 1.1);
  if (!ok.length) return null; const w = ok.map(q => ({ nose: b.lead ? 1.5 : .5, head: 1.3, lear: 1.1, rear: 1.1 })[q.key] ?? 1); let r = Math.random() * w.reduce((a, c) => a + c, 0); for (let i = 0; i < ok.length; i++) if ((r -= w[i]) <= 0) return ok[i]; return ok[0];
}
const seatOf = key => spots.find(q => q.key === key) || (you && you.seats.find(q => q.key === key));
// Where the middle of the butterfly goes when its feet are on a seat.
const onSeat = (q, u) => [q.x + (q.side || 0) * u * .16, q.y - u * (q.side ? .2 : q.key === 'nose' ? .4 : .43)];
function perchOn(b, foot, speed) {          // fly to a spot and touch down; true once standing
  const [x, y] = foot, dx = Math.abs(b.x - x), high = dx > b.u * .7 ? b.u * .8 : 0;
  if (b.back && you) { const s = b.x < you.x ? -1 : 1; to(b, clamp(you.x + s * you.w * 2, b.u, W - b.u), Math.max(b.u, you.y - you.w * .7), .96, speed); flap(b, 23, .4, .8); return false; }     // come round, not through
  to(b, x, y - high, .94, speed); b.want.firm = 1 + 2 * clamp(1 - away(b) / (base * 2), 0, 1); b.want.legs = dx < b.u * 2 ? 1 : 0; flap(b, 21, .5, .72); return !high && away(b) < b.u * .24;
}
function sitStill(b, foot, stir = 0) {       // stir: 0 calm, 1 about to leave
  b.want.pin = foot; b.want.z = .94; b.want.legs = 1; b.want.turn = 3.5; if ((b.m.look = (b.m.look ?? 0) - dt) < 0) { b.m.look = rand(1.4, 3.4); b.m.yaw = pick([.2, .7, 1.2, Math.PI - .2, Math.PI - .7, Math.PI - 1.2]); b.m.roll = rand(-.1, .1); }
  b.want.q = pose(b.m.yaw, b.m.roll); if (stir > .12) flap(b, 9 + 15 * stir, .75, .5 + .2 * stir); else if (Math.sin(b.age * .9) > .75) flap(b, 6, .8, .55); else flap(b, 2, .95, .52);
}

const ACTS = {
  // Round the person in depth: past one shoulder, behind the head, out the other side.
  roam(b) {
    const m = b.m, c = you ? { x: you.x, y: you.y, r: clamp(W * .55, you.w * 1.25, you.w * 2.5), h: you.w } : { x: home.x + home.w / 2, y: H * .42, r: home.w * .33, h: H * .13 };
    m.a ??= Math.atan2((b.z - 1) * 2, (b.x - c.x) / c.r); m.way ??= Math.random() < .5 ? 1 : -1; m.left ??= b.lead ? rand(2.5, 5) : rand(3, 9);
    if (m.x === undefined || (m.t -= dt) < 0 || away(b) < base * .6) {
      m.a += m.way * rand(.55, 1.15); m.t = 1.7; const back = Math.sin(m.a) > 0 && !(you && m.left - b.T < 2), r = c.r * rand(.75, 1.25);
      m.x = clamp(c.x + Math.cos(m.a) * r, -b.u * .5, W + b.u * .5); m.y = c.y + c.h * (back ? rand(-1.2, .5) : Math.random() < .5 ? rand(1.5, 2.4)   : rand(-2, -1.4)); m.y = clamp(m.y, b.u * .6, H - b.u * .6); m.z = back ? 1 + Math.sin(m.a) * .55 : 1 - Math.abs(Math.sin(m.a)) * .2;
      if (Math.random() < .14) m.way *= -1;
    }
    to(b, m.x, m.y, m.z, 5.2); b.want.wild = 1; (b.age * .9 + b.i) % 2.6 > 2.1 ? flap(b, 3, .4, .12) : flap(b, 22, .36, .84);
    if (b.T > m.left) { const q = (you && !(room && Math.random() < .4) && free(b)) || ledge(b); if (q) go(b, 'visit', { seat: q.key || q }); else m.left = b.T + 1; }
  },
  // Straight to a seat on the person: shoulder, ear, nose, hair.
  visit(b) {
    const m = b.m, q = seatOf(m.seat); if (!q) { m.lost = (m.lost || 0) + dt; flap(b, 20, .4, .75); if (m.lost > .5) go(b, 'roam'); return; } m.lost = 0;
    const foot = onSeat(q, b.u), pace = seatInfo.get(m.seat)?.pace ?? 0;
    if (!m.sat) { if (perchOn(b, foot, 9)) { m.sat = true; m.for = m.tap ? rand(25, 40) : b.keen < .5 ? rand(14, 26) : rand(7, 14); m.at = b.T; } else if (b.T > 5) go(b, 'roam'); return; }
    if (pace > 1.7) { b.last = null; go(b, 'startle', { from: [q.x, q.y] }); return; }
    if (m.seat === 'nose' && !room) b.want.u = sizeAt(b, 1) * .74;            // small enough to see past
    sitStill(b, foot, clamp((pace - .2) / .8, 0, 1)); if (b.T - m.at > m.for) { b.last = m.seat; go(b, 'roam', { left: rand(2, 4) }); }
  },
  // You moved too fast: off it goes, up and out, and back once you are still.
  startle(b) {
    const m = b.m; m.dir ??= b.x < (you ? you.x : W / 2) ? -1 : 1; m.x ??= clamp(b.x + m.dir * base * rand(2.4, 4), base, W - base); m.y ??= Math.max(base, b.y - base * rand(1.6, 3)); to(b, m.x, m.y, rand(.95, 1), 9); b.want.wild = 1.2; flap(b, 27, .4, .92); if (b.T > .9) go(b, 'roam', { left: rand(.8, 2) });
  },
  // A finger: everyone who fits gets a fingertip, the others keep the hand company.
  finger(b) {
    const m = b.m, spots = hand ? hand.spots : [], s = spots.find(q => q.key === m.seat) || spots.find(q => !taken(q.key, b)); if (!hand) { flap(b, 20, .4, .75); return; } if (!s) { m.seat = null; ACTS.play(b); return; }
    if (s.key !== m.seat) { m.seat = s.key; m.sat = false; } const foot = [s.x, s.y - b.u * .43]; b.palm = false;
    if (!m.sat) { if (perchOn(b, foot, 9.5) && hand.calm > .05) m.sat = true; return; }
    if (hand.pace > 1.6) { m.sat = false; return; } sitStill(b, foot, clamp((hand.pace - .22) / 1.1, 0, 1)); b.want.z = hand.z;
  },
  // An open hand: circle it, now in front and now behind, and drop in to the palm.
  play(b) {
    if (!hand) { flap(b, 20, .4, .75); b.want.wild = .5; return; } const m = b.m, p = hand.palm; m.a ??= Math.atan2(b.y - p.y, b.x - p.x); m.way ??= b.i % 2 ? 1 : -1; m.r ??= b.lead ? 1 : rand(.95, 1.5); m.tilt ??= b.lead ? .3 : rand(-.7, .7); m.t = (m.t || 0) + dt;
    const turn = b.lead ? m.t % 6 : (m.t + b.i * 1.3) % 11;
    if (hand.sign === 'play' && m.t > .7 && turn > 3.2 && turn < 5.4) { to(b, p.x + (b.lead ? 0 : p.r * .5 * Math.sin(b.i * 2)), p.y - p.r * .25, hand.z - .05, 7); b.want.turn = 5; b.want.q = pose(Math.PI / 2, .25 * Math.sin(b.age * 2), .5); flap(b, 14, .5, .6); return; }
    m.a += m.way * dt * 2.1; const d = p.r * 2.9 * m.r + b.u * .8, deep = Math.sin(m.a);
    to(b, clamp(p.x + Math.cos(m.a) * d, b.u, W - b.u), clamp(p.y - p.r * .8 + Math.cos(m.a) * d * m.tilt - deep * d * .3, b.u, H - b.u * .5), hand.z + deep * .2, 8.5); b.want.wild = .4; if (Math.abs(b.x - p.x) > p.r * 2.1) b.palm = deep > 0; flap(b, 23, .4, .82);
  },
  caught(b) { const p = hand && hand.palm; if (p) b.want.pin = [p.x, p.y]; b.want.u = 4; b.want.grow = 9; b.palm = true; flap(b, 24, .7, .5); if (b.T > .3) b.hidden = true; },
  free(b) {
    const m = b.m; if (b.T < .05 && hand) { b.x = hand.palm.x; b.y = hand.palm.y; b.vx = b.vy = 0; b.u = 6; } b.hidden = false; b.palm = b.T < .25; m.x ??= b.x + (b.i % 3 - 1) * base; m.y ??= b.y; const k = Math.min(1, b.T / 1.6);
    to(b, clamp(m.x + Math.sin(b.T * 4.4 + b.i) * base * 1.3, base, W - base), Math.max(base, m.y - H * .3 * k - H * .05), .92, 7); flap(b, 26, .4, .9); if (b.T > 1.9) go(b, 'roam', { left: rand(.3, 1.5) });
  },
  // Two fingers in a V: loops above them, one after another round the same ring.
  trick(b) {
    const m = b.m, p = hand && hand.palm; if (p && !m.go) { m.R = clamp(p.r * 1.8, base * 1.3, H * .16); m.c = [clamp(p.x, m.R * 1.5, W - m.R * 1.5), Math.max(m.R * 1.5, p.y - p.r * 3.6 - m.R * 1.2)]; m.z = hand.z; } if (!m.c) return; const [cx, cy] = m.c, R = m.R; b.palm = false;
    if (!m.go) { m.a0 ??= party ? b.i / bugs.length * Math.PI * 2 : 0; to(b, cx + R * Math.sin(m.a0), cy + R * Math.cos(m.a0), m.z, 10); flap(b, 23, .4, .82); if (away(b) < base * .3 || b.T > 1.6) { m.go = true; m.a = m.a0; } return; }
    m.a += (5 - 1.4 * (1 - Math.cos(m.a)) / 2) * dt; b.want.pin = [cx + R * Math.sin(m.a), cy + R * Math.cos(m.a)]; b.want.z = m.z + .16 * Math.sin(m.a); b.want.turn = 14; b.want.q = aim([Math.cos(m.a), Math.sin(m.a), .25 * Math.cos(m.a)], [-Math.sin(m.a), Math.cos(m.a), .55]); flap(b, 25, .4, .85);
    if (m.a - m.a0 > Math.PI * 4) { b.did = 'loop'; b.didAt = now; go(b, hand && hand.sign ? 'play' : 'roam', { left: rand(.5, 2) }); }
  },
  // Finger and thumb in a ring: line up, through the hole, behind the hand, and round the side again.
  through(b) {
    const m = b.m; if (hand && hand.hole && !(m.p > 1)) m.h = hand.hole; const h = m.h; if (!h) { flap(b, 20, .4, .75); return; } m.p ??= 0; m.st = (m.st || 0) + dt; const next = n => { m.p = n; m.st = 0; }, fit = Math.min(sizeAt(b, 1), h.r * .62);
    m.d ??= (Math.sign(h.x - (hand ? hand.palm.x : W / 2)) || 1) * (h.x < base * 3 ? -1 : h.x > W - base * 3 ? -1 : 1);
    if (m.p === 0) { b.palm = false; to(b, clamp(h.x + m.d * (h.r * 1.6 + base * (1.4 + (party ? b.i * .35 : 0))), b.u, W - b.u), h.y - base * (.2 + (b.i % 3) * .4), hand ? hand.z - .1 : .9, 9); flap(b, 23, .4, .8); if (b.T > (party ? b.i * .5 : 0) && (away(b) < base * .5 || b.T > 2.4)) { m.from = [b.x, b.y]; next(1); } }
    else if (m.p === 1) { const k = Math.min(1, m.st / .7), e = ease(k); b.want.pin = [m.from[0] + (h.x - m.from[0]) * e, m.from[1] + (h.y - m.from[1]) * e]; b.want.u = fit; b.want.grow = 8; b.want.turn = 8; b.want.q = aim([-m.d * (1 - e) + .001, .3, -1], [0, 1, .5]); flap(b, 25, .5, .7); if (m.st > .86) next(2); }
    else if (m.p === 2) { b.palm = true; m.q ??= hand ? hand.palm : h; const side = -m.d; to(b, clamp(h.x + side * (Math.abs(m.q.x - h.x) + m.q.r * 3 + base * 1.6), base, W - base), h.y - base * 1.2, 1.02, 7); if (m.st < .5) b.want.u = fit; b.want.grow = 3; flap(b, 24, .4, .82); if (m.st > 1.9 || away(b) < base * .5) { b.palm = false; b.did = 'ring'; b.didAt = now; go(b, hand && hand.sign ? 'play' : 'roam', { left: rand(.4, 2) }); } }
  },
  leave(b) {
    const m = b.m; m.d ??= b.x < W / 2 ? -1 : 1; if (b.T < (m.wait || 0)) { ACTS.roam({ ...b, m: m.idle ??= {}, want: b.want, T: 0 }); return; } to(b, W / 2 + m.d * (W / 2 + cap * 3), Math.max(cap, b.y - H * .04), .95, 11); b.want.loose = true; flap(b, 25, .4, .88);
    if (b.x < -cap * 1.9 || b.x > W + cap * 1.9) { b.hidden = true; if (b.lead) { go(b, 'gone'); wave = now + 1; } else b.dead = true; }
  },
  gone(b) { b.hidden = true; if (now > wave) { bring(); go(b, 'arrive'); } },
  arrive(b) {
    const m = b.m; if (!m.set) { m.set = true; const side = b.lead ? (Math.random() < .5 ? -1 : 1) : [-1, 1, 0][b.i % 3]; m.x = home.x + home.w * rand(.12, .88); m.y = H * rand(.15, .6); b.x = side ? W / 2 + side * (W / 2 + cap * 1.8) : m.x; b.y = side ? H * rand(.1, .6) : -cap * 1.8; b.z = 1; b.vx = b.vy = 0; b.back = b.palm = false; }
    b.hidden = b.T < b.i * .28; if (b.hidden) { b.want.pin = [b.x, b.y]; b.want.loose = true; return; } to(b, m.x, m.y, .96, 10); b.want.loose = b.T < b.i * .28 + .9; b.want.wild = .6; flap(b, 24, .4, .86); if (b.T > b.i * .28 + 1.1) go(b, 'roam', { left: rand(.2, 2.5) });
  }
};
function bring() { for (let i = 1; i <= FRIENDS; i++) { const b = make(i); b.u = base * b.grade; go(b, 'arrive'); bugs.push(b); } party = 2; }
function invite() { if (party) return; party = 1; go(lead, 'leave'); }
// Someone touched the picture: the best placed butterfly goes and sits there.
function call(key, x, y) { const able = bugs.filter(b => !b.hidden && !FIXED.includes(b.act) && !b.m.tap); const b = (able.length ? able : [lead]).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]; if (FIXED.includes(b.act)) return; go(b, 'visit', { seat: key, tap: true }); b.back = false; }
const inUse = key => bugs.some(b => b.act === 'visit' && b.m.seat === key);
function bye() { if (party !== 2) return; party = 0; for (const b of bugs) if (!b.lead) go(b, 'leave', { wait: b.i * .18 }); }

const SIGNS = { land: 'finger', play: 'play', loop: 'trick', ring: 'through' }, FIXED = ['leave', 'gone', 'arrive', 'free', 'caught'], ONCE = ['trick', 'through'], HANDS = ['finger', 'play'];
let lastSign = null, noHand = 9, nearest = null;             // nearest: always caught, as it was over the palm a moment ago
const reach = b => Math.hypot(b.x - hand.palm.x, b.y - hand.palm.y);
function decide(b, sign) {
  if (FIXED.includes(b.act)) { if (b.act === 'caught' && !(hand && hand.caught)) go(b, 'free'); return; }
  if (hand && hand.caught) { if (hand.fresh && (b === nearest || reach(b) < Math.max(hand.palm.r * 2.8, b.u * 1.4)) && !b.hidden && b.z < 1.2) go(b, 'caught'); else if (HANDS.includes(b.act) && b.act !== 'play') go(b, 'play'); return; }
  if (ONCE.includes(b.act)) { if (b.T > 7) go(b, 'roam'); return; }
  if (sign && now > b.joinAt && b.join) { const act = b.did === sign && now - b.didAt < 5 ? 'play' : SIGNS[sign]; if (b.act !== act && act) go(b, act); }
  else if (HANDS.includes(b.act) && noHand > (b.act === 'finger' ? .3 : .9)) go(b, b.act === 'finger' ? 'startle' : 'roam', b.act === 'finger' ? {} : { left: rand(.2, 1.5) });
}
/* s: { hand, you, covered(x, y) }. hand: { sign, held, calm, pace, caught, over, palm, hole, spots, z } */
function live(step, s = {}) {
  dt = step; now += dt; hand = s.hand || null; const had = you; you = s.you || null; covered = s.covered || (() => 0); const near = r => 1 - Math.exp(-dt * r);
  // On the back camera size follows the picture: close up on a face it is as big as a real one would be. Facing the user it stays small.
  const head = you ? you.w : room && hand ? hand.palm.r * 3.8 : 0, grow = s.grow || 1; zoom = s.zoom || 1; if (grow !== 1) { base *= grow; for (const b of bugs) { b.x = W / 2 + (b.x - W / 2) * grow; b.y = H / 2 + (b.y - H / 2) * grow; b.u *= grow; if (b.m.x !== undefined) { b.m.x = W / 2 + (b.m.x - W / 2) * grow; b.m.y = H / 2 + (b.m.y - H / 2) * grow; } } }
  const fit = room ? clamp(head ? head * .3 : cap * .68 * zoom, cap * .4, W * .21) : head ? clamp(head * .3, cap * .52, cap * .92) : cap * .8; base += (fit - base) * near(had ? 1.5 : 6); most = room ? Math.max(base * 1.15, cap * .4) : cap;
  spots = s.spots || []; const [sx, sy] = s.shift || [0, 0];
  if (sx || sy) for (const b of bugs) if (!b.m.sat) { b.x += sx; b.y += sy; if (b.m.x !== undefined && b.act !== 'arrive') { b.m.x += sx; b.m.y += sy; if (b.m.x < 0 || b.m.x > W || b.m.y < 0 || b.m.y > H) b.m.t = 0; } }       // the phone turned: they stay where they were in the room
  for (const q of [...(you ? you.seats : []), ...spots]) { const own = q.w || you.w; const o = seatInfo.get(q.key); let pace = 0; if (o && now - o.at < .3) { const v = Math.hypot(q.x - o.x - sx, q.y - o.y - sy) / own / dt; pace = o.pace + (Math.min(v, 9) - o.pace) * near(v > o.pace ? 11 : 4); } seatInfo.set(q.key, { x: q.x, y: q.y, at: now, pace }); }
  if (you && !had) for (const b of bugs) if (b.act === 'roam') b.m.left = b.T + (b.lead ? .15 : rand(.3, 2.5));        // someone came in: go and say hello
  const sign = hand && SIGNS[hand.sign] ? hand.sign : null; noHand = hand && (hand.sign || hand.caught) ? 0 : noHand + dt;
  if (sign && sign !== lastSign) for (const b of bugs) { b.join = b.lead || Math.random() < b.keen; b.joinAt = now + (b.lead ? 0 : rand(.05, .9)); } if (sign || !hand) lastSign = sign;
  if (called !== null && !(hand && hand.sign === called)) called = null; if (hand && hand.held > .5 && called === null) { if (hand.sign === 'call') { called = 'call'; invite(); } if (hand.sign === 'bye') { called = 'bye'; bye(); } }

  nearest = hand && hand.fresh ? bugs.filter(b => !b.hidden && b.z < 1.2).sort((a, b) => reach(a) - reach(b))[0] : null; if (nearest && reach(nearest) > Math.max(hand.palm.r * 6, nearest.u * 3.5)) nearest = null;
  for (const b of bugs) {
    b.T += dt; b.age += dt; Object.assign(b.want, { x: b.x, y: b.y, z: b.z, speed: 0, u: null, grow: 4, q: null, turn: 6, legs: 0, wild: 0, firm: 1, pin: null, loose: false, rate: 20, mid: .4, amp: .8 });
    decide(b, sign); if (!HANDS.includes(b.act) && !ONCE.includes(b.act) && b.act !== 'free' && b.act !== 'caught') b.palm = false; ACTS[b.act](b); move(b, near);
  }
  for (let i = bugs.length - 1; i > 0; i--) if (bugs[i].dead) bugs.splice(i, 1);
}
function move(b, near) {
  const w = b.want, px = b.x, py = b.y, pz = b.z, seated = !!w.pin;
  if (w.pin) { const k = near(b.act === 'visit' || b.act === 'finger' ? 45 : 16); b.x += (w.pin[0] - b.x) * k; b.y += (w.pin[1] - b.y) * k; b.z += (w.z - b.z) * near(6); b.vx += ((b.x - px) / dt - b.vx) * near(12); b.vy += ((b.y - py) / dt - b.vy) * near(12); b.vz = 0; }
  else {
    const dx = w.x - b.x, dy = w.y - b.y, d = Math.hypot(dx, dy) || 1, v = Math.min(w.speed, d * 3.6 * w.firm), t = b.age, n = w.wild * base;
    let ax = dx / d * v + (Math.sin(t * 2.9) + Math.sin(t * 4.7 + b.i)) * n * .55, ay = dy / d * v + (Math.sin(t * 3.7 + 2) + Math.sin(t * 6.1 + b.i)) * n * .75;
    for (const o of bugs) if (o !== b && !o.hidden && Math.abs(o.z - b.z) < .3) { const ox = b.x - o.x, oy = b.y - o.y, r = (o.u + b.u) * 1.15, e = Math.hypot(ox, oy) || 1; if (e < r && w.firm < 1.5) { const f = (1 - e / r) * base * 7; ax += ox / e * f; ay += oy / e * f; } }
    if (you && !b.back && b.act !== 'visit' && b.act !== 'finger' && !w.loose) { const rx = you.w * .75 + b.u, ry = you.w * .95 + b.u, ox = (b.x - you.x) / rx, oy = (b.y - you.y) / ry, e = Math.hypot(ox, oy) || .01; if (e < 1) { const f = (1 - e) * base * 14; ax += ox / e * f; ay += oy / e * f; } }      // no flying across the face
    const k = near(6.5 * w.firm); b.vx += (ax - b.vx) * k; b.vy += (ay - b.vy) * k; b.vz += (clamp((w.z - b.z) * 2.2, -.9, .9) - b.vz) * near(5); b.x += b.vx * dt; b.y += b.vy * dt; b.z = clamp(b.z + b.vz * dt, .72, 1.75);
  }
  if (!w.loose) { const o = room ? -b.u * 4 : b.u * .8; b.x = clamp(b.x, o, W - o); b.y = clamp(b.y, o, H - (room ? o : b.u * .3)); }        // in a room it may be left behind, and flies back in
  // It may only slip behind the person, or come out again, where the person is not in the way.
  const behind = b.z > 1.03 && !seated; if (behind !== b.back) { const r = b.u; if (Math.max(covered(b.x, b.y), covered(b.x - r, b.y), covered(b.x + r, b.y), covered(b.x, b.y - r * .8), covered(b.x, b.y + r * .7)) < .2) b.back = behind; }
  const speed = Math.hypot(b.vx, b.vy); if (!w.q) { const deep = -b.vz * base * 9; if (speed + Math.abs(deep) > base * .5) { const l = Math.hypot(b.vx, deep) + base * .4, bank = clamp((w.x - b.x) / (base * 5), -.5, .5); b.want.q = aim([b.vx, -b.vy * .7 + l * .42, deep + base * .25], [bank, 1, .55]); } }
  if (b.want.q) b.q = slerp(b.q, b.want.q, near(w.turn));
  const u = w.u ?? sizeAt(b, b.z); b.u = Math.min(most, b.u * Math.pow(u / b.u, near(w.grow)));
  b.mid += (w.mid - b.mid) * near(7); b.amp += (w.amp - b.amp) * near(7); b.rate += (w.rate - b.rate) * near(8); b.legs += (w.legs - b.legs) * near(6); b.phase += b.rate * dt;
}
/* layer: 'back' behind the person, 'palm' behind the hand, 'front'. Returns the ones drawn. */
const layerOf = b => b.palm ? 'palm' : b.back ? 'back' : 'front';
function paint(layer) {
  const list = bugs.filter(b => !b.hidden && layerOf(b) === layer); art.clear();
  for (const b of list) { const lift = Math.min(1, b.rate / 16) * b.amp * (1 - b.legs); b.py = b.y + b.u * .15 * lift * Math.cos(b.phase); art.add({ coat: b.coat, m: matrix(b.q), centre: [0, .05, .1], x: b.x, y: b.py, unit: b.u, wing: Math.min(1.52, b.mid + b.amp * Math.sin(b.phase)), lag: Math.cos(b.phase) * Math.min(1.6, .3 + b.rate / 14) * Math.min(1, b.amp * 1.6), time: b.age, legs: b.legs, walk: 0, gait: 0, deep: b.z * 60 + b.i * .01, fog: clamp((b.z - 1) * .4, 0, .28) }); }
  if (list.length || art.dirty) art.show(); art.dirty = list.length > 0; return list;
}
return { bugs, lead, resize, live, paint, invite, bye, call, inUse, layerOf, set room(v) { room = v; }, set ledge(f) { ledge = f; }, get act() { return lead.act; }, get sitting() { return bugs.some(b => b.act === 'visit' && b.m.sat); }, get behind() { return bugs.some(b => b.back && !b.hidden); }, get party() { return party; }, get cap() { return cap; }, get base() { return base; }, seatInfo };
}
