/* How the butterfly moves and what it feels like doing. Drawing is in butterfly.js. */
'use strict';
function createLife(bug, onAct = () => {}) {

/* Rotations as quaternions [x, y, z, w]. TOP looks down on the back.
   SIDE looks from the right, head to the right, wings up. */
const mul = (a, b) => [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const spin = (x, y, z, a) => [x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2), Math.cos(a / 2)];
const slerp = (a, b, k) => { let d = a.reduce((s, v, i) => s + v * b[i], 0); if (d < 0) { b = b.map(v => -v); d = -d; } const o = Math.acos(Math.min(1, d)), n = Math.sin(o); return n < 1e-4 ? a : a.map((v, i) => (v * Math.sin((1 - k) * o) + b[i] * Math.sin(k * o)) / n); };
const matrix = ([x, y, z, w]) => [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)];
const TOP = spin(1, 0, 0, -.3), SIDE = mul(spin(0, 1, 0, .24), mul(spin(1, 0, 0, .1), [-.5, -.5, -.5, .5]));

const LEFT = mul(spin(0, 1, 0, Math.PI), SIDE), AWAY = spin(1, 0, 0, .5 - Math.PI / 2), FRONT = mul(spin(1, 0, 0, .55), [0, Math.SQRT1_2, Math.SQRT1_2, 0]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);

/* The butterfly's body. Activities never move it directly: they fill in "want",
   and it steers, turns and changes its wing beat towards that. */
const b = { x: 0, y: 0, vx: 0, vy: 0, size: .5, q: TOP, mid: .35, amp: .8, rate: 18, phase: 0, legs: 0, gait: 0, walk: 0, bank: 0, head: 0, cy: .05, cz: .1 };
const want = {};
let W, H, U, floor, act = 'fly', chosen = 'auto', T = 0, mem = {}, queue = [], gone = 0;
const look = { drag: null, yaw: 0, pitch: 0 };
function resize(w, h, bar, em, dpr) {
  const first = !W; W = w; H = h; floor = H - bar; U = Math.min(W / 3.3, floor / 2.85);
  bug.resize(W, H, dpr, em);
  if (first) { b.x = W / 2; b.y = H * .45; }
}
// The biggest it may ever be: wings about a tenth of the picture's width. Nothing can exceed this.
const flySize = () => W * .046 / U;

/* Ways of holding itself. a is the direction of travel, 0 = right, up = positive. */
const sideways = (vx, vy, tilt = .3) => { const right = mem.right = Math.abs(vx) > U * .12 ? vx > 0 : mem.right ?? true, p = clamp(Math.atan2(-vy, Math.abs(vx) + U * .3), -.7, .7); return mul(spin(1, 0, 0, tilt), mul(spin(0, 0, 1, right ? p : -p), right ? SIDE : LEFT)); };
const above = (a, tilt = -.35) => mul(spin(1, 0, 0, tilt), mul(spin(0, 0, 1, a - Math.PI / 2), spin(0, 1, 0, b.bank)));
// Side on, leaning its head round towards us (yaw) and tilting it (roll).
const face = (yaw = 0, roll = 0) => { const r = mem.right !== false; return mul(spin(1, 0, 0, .22), mul(spin(0, 0, 1, roll), mul(spin(0, 1, 0, r ? -yaw : yaw), r ? SIDE : LEFT))); };
const flap = (rate, mid, amp) => { want.rate = rate; want.mid = mid; want.amp = amp; };
const to = (x, y, speed) => { want.x = x; want.y = y; want.speed = speed * U * .75; };
const gap = () => Math.hypot(want.x - b.x, want.y - b.y);
function spot() {                         // somewhere new, a fair distance away
  const mx = Math.min(W * .3, U * b.size * 1.25), my = Math.min(H * .25, U * b.size * 1.2);
  for (let i = 0; i < 12; i++) { mem.x = rand(mx, W - mx); mem.y = rand(my, floor - my * .8); if (Math.hypot(mem.x - b.x, mem.y - b.y) > Math.min(W, H) * .38) break; }
}
function land(x) {                        // true once it is standing on the ground
  const foot = floor - U * b.size * .47; want.size = flySize();
  if (!mem.down) {
    to(x, foot, 1.5); want.q = sideways(b.vx, b.vy * .3, .2); want.wild = .25 * clamp(gap() / U, 0, 1); flap(18, .5, .72); want.legs = gap() < U * .7 ? 1 : 0;
    if (gap() < U * .09) mem.down = true;
    return false;
  }
  want.y = foot; want.wild = 0; want.legs = 1; return true;
}

const ACTS = {
  fly: { secs: 12, step() {
    if (mem.x === undefined || gap() < U * .45 || (mem.t -= mem.dt) < 0) { spot(); mem.t = rand(2, 4); mem.size = flySize() * rand(.35, 1); mem.side = Math.random() < .55; mem.coast = rand(0, 6); }
    to(mem.x, mem.y, 2.1); want.size = mem.size; want.wild = 1;
    want.q = mem.side ? sideways(b.vx, b.vy) : above(b.head);
    (T + mem.coast) % 2.6 > 2.05 ? flap(3, .38, .1) : flap(21, .36, .82);    // flap, flap, coast
  } },
  loop: { secs: 11, step() {
    const R = Math.min(H * .23, W * .24), cx = W / 2, cy = floor * .5; want.size = flySize() * .85;
    if (!mem.go) { to(cx, cy + R, 2.2); want.q = sideways(U, 0); flap(20, .4, .8); want.wild = .3; if (gap() < U * .25 || T > 4) { mem.go = true; mem.a = 0; } return; }
    const speed = 2.9 - .9 * (1 - Math.cos(mem.a)) / 2; mem.a += speed * mem.dt;   // slower over the top
    if (mem.a > Math.PI * 6) { mem.go = false; mem.over = true; T = 0; return; }
    want.pin = [cx + R * Math.sin(mem.a), cy + R * Math.cos(mem.a)];
    want.q = mul(spin(1, 0, 0, .3), mul(spin(0, 0, 1, mem.a), SIDE)); want.turn = 14;
    Math.cos(mem.a) < -.2 ? flap(5, .3, .2) : flap(24, .4, .85);
  } },
  glide: { secs: 13, step() {
    if (mem.dir === undefined) { mem.dir = b.x < W / 2 ? 1 : -1; mem.t0 = T; }
    const edge = Math.min(W * .3, U * .75); want.size = flySize() * (.75 + .25 * Math.sin(T * .7)); want.wild = 0;
    if ((mem.dir > 0 && b.x > W - edge * 1.2) || (mem.dir < 0 && b.x < edge * 1.2)) { mem.dir *= -1; mem.t0 = T; }
    to(mem.dir > 0 ? W - edge * .9 : edge * .9, floor * (.46 + .24 * Math.sin(T * 1.15)), 1.7);
    want.q = above(b.head, -.75); T - mem.t0 < .7 ? flap(17, .4, .7) : flap(2, .24, .05);
  } },
  // Away into the picture until it is a speck, then back, stopping while it is still small.
  far: { secs: 12, step() {
    const z = T < 5 ? 9 * Math.pow(Math.min(1, T / 4.6), 1.6) : 9 * Math.pow(Math.max(0, 1 - (T - 5.8) / 4.6), 1.6), out = T < 5.4;
    mem.gx ??= W * rand(.35, .65); const k = 1 / (1 + (T > 5 && T < 5.8 ? 9 : Math.min(9, z)));
    want.size = flySize() * k; want.grow = 7; want.wild = .15 + .5 * k; want.turn = 4;
    to(mem.gx + Math.sin(T * 1.5) * W * .16 * k, floor * (.36 + .2 * k) + Math.cos(T * 1.1) * H * .08 * k, 1.8);
    want.q = mul(spin(0, 0, 1, Math.sin(T * 1.5) * .3), out ? AWAY : FRONT); flap(20, .4, .8);
  } },
  walk: { secs: 14, step() {
    if (!land(clamp(b.x, W * .2, W * .8))) return;
    if (mem.dir === undefined) { mem.dir = b.x < W / 2 ? 1 : -1; mem.t = rand(2, 3.5); mem.move = true; mem.right = mem.dir > 0; }
    if ((mem.t -= mem.dt) < 0) { mem.move = !mem.move; mem.t = mem.move ? rand(2, 4) : rand(.8, 1.8); if (mem.move && Math.random() < .3) mem.dir *= -1; }
    const edge = Math.min(W * .3, U * .8); if (b.x > W - edge) mem.dir = -1; if (b.x < edge) mem.dir = 1;
    want.x = b.x + mem.dir * U; want.speed = mem.move ? U * .3 : 0; want.gait = mem.move ? 1 : 0; want.turn = 3.2;
    want.q = mul(spin(1, 0, 0, .16), mul(spin(0, 1, 0, mem.dir * .3), mem.dir > 0 ? SIDE : LEFT));
    mem.move ? flap(2.2, 1.28, .12) : flap(2.6, .85, .6);
  } },
  rest: { secs: 11, step() {
    if (!land(W * (b.x < W / 2 ? .4 : .6))) return;
    want.speed = 0; want.x = b.x; want.turn = 1.6;
    want.q = mul(spin(1, 0, 0, .3), mul(spin(0, 1, 0, .2 + Math.sin(T * .45) * .75), mem.right === false ? LEFT : SIDE)); flap(1.5, .78, .68);
  } },
  // Nobody's hand in sight: come up to the glass and have a look at whoever is watching.
  hello: { secs: 11, step() {
    if (mem.t === undefined || (mem.t -= mem.dt) < 0) {
      mem.n = (mem.n || 0) + 1; mem.t = rand(1.1, 2); mem.x = W / 2 + (mem.n % 2 ? 1 : -1) * rand(.04, .22) * W; mem.y = floor * rand(.34, .56);
      mem.size = flySize() * (mem.n % 3 === 2 ? 1 : rand(.6, .9)); mem.roll = (mem.n % 2 ? 1 : -1) * rand(.15, .4); mem.yaw = -Math.sign(mem.x - W / 2) * rand(.1, .5);
    }
    to(mem.x, mem.y, 2.2); want.size = mem.size; want.wild = .25; want.turn = 4;
    want.q = mul(spin(0, 0, 1, mem.roll), mul(spin(0, 1, 0, mem.yaw), FRONT)); flap(17, .42, .72);
  } },
  // Someone's hand: notice it, peek from a few sides, then settle on a fingertip.
  friend: { secs: 1e9, step() {
    const h = mem.hand && mem.hand.perch && { ...mem.hand.perch, calm: mem.hand.calm }; if (!h) { flap(18, .4, .75); want.wild = .3; return; }
    const s = U * b.size, foot = [h.x, h.y - s * .44]; want.size = flySize();
    mem.stage ??= 'notice'; mem.st = (mem.st || 0) + mem.dt; const stage = n => { mem.stage = n; mem.st = 0; };
    if (mem.stage !== 'sit') mem.right = h.x > b.x;
    if (mem.stage === 'notice') { to(b.x, b.y, 0); want.wild = .5; want.q = face(.35, .25 * Math.sin(T * 5)); flap(20, .4, .75); if (mem.st > .45) { mem.n = 0; stage('peek'); } }
    else if (mem.stage === 'peek') {
      if (!mem.n || mem.st > mem.hop) { mem.n++; mem.st = 0; mem.hop = rand(.6, .9); const a = (mem.n % 2 ? 1 : -1) * rand(.35, 1.1); mem.off = [Math.sin(a), -Math.cos(a) * .9 - .25, mem.n % 2 ? 1.75 : 1.05]; }
      to(clamp(h.x + mem.off[0] * mem.off[2] * s, s, W - s), clamp(h.y + mem.off[1] * mem.off[2] * s, s, floor), 3.2); want.wild = .3;
      want.q = face(.45, (mem.n % 2 ? 1 : -1) * .28); flap(20, .42, .75);
      if (mem.n > 1 && h.calm > .3) stage('land');
    } else if (mem.stage === 'land') {
      to(...foot, 2.2); want.q = face(.3); want.legs = 1; flap(19, .6, .65);
      if (h.calm <= 0) { mem.n = 2; stage('peek'); } else if (gap() < s * .16) { stage('sit'); mem.look = 0; }
    } else {
      if (h.x !== undefined) want.pin = foot; want.tight = !!mem.hand.tight; want.legs = 1; want.turn = 3;
      if ((mem.look -= mem.dt) < 0) { mem.look = rand(1.2, 2.6); mem.yaw = rand(-.35, 1.05); mem.roll = rand(-.14, .14); if (Math.random() < .25) mem.right = !mem.right; }
      want.q = face(mem.yaw, mem.roll); Math.sin(T * .8) > .6 ? flap(7, .8, .6) : flap(1.9, .95, .5);
    }
  } },
  // A person in view: hover beside them, have a look, then settle on a shoulder or the top of the head.
  visit: { secs: 30, step() {
    const p = you; if (!p) { mem.over = true; return; } const s = U * flySize(), stage = n => { mem.stage = n; mem.st = 0; }; want.size = flySize(); mem.st = (mem.st || 0) + mem.dt;
    mem.side ??= (b.x < p.x ? -1 : 1) * (p.x + (b.x < p.x ? -1 : 1) * (p.w * 1.3 + s * 1.4) < s || p.x + (b.x < p.x ? -1 : 1) * (p.w * 1.3 + s * 1.4) > W - s ? -1 : 1);
    if (!mem.stage) stage('look');
    if (mem.stage === 'look') {
      const hop = Math.floor(mem.st / 1.3) % 3; mem.right = b.x < p.x;
      to(clamp(p.x + mem.side * (p.w * [1.3, 1, 1.45][hop] + s * 1.4), s, W - s), clamp(p.y + p.w * [-.1, -.75, .25][hop], s, floor - s), 2.4); want.wild = .3; want.q = face(.4, .25 * Math.sin(T * 1.7)); flap(20, .42, .75);
      if (mem.st > 4.2) { const seats = p.seats.map((q, i) => i).filter(i => p.seats[i] && p.seats[i].y > s * 1.1 && p.seats[i].y < floor && p.seats[i].x > s && p.seats[i].x < W - s); if (!seats.length) { mem.over = true; return; } mem.seat = seats[Math.random() * seats.length | 0]; stage('land'); }
      return;
    }
    const q = p.seats[mem.seat]; if (!q) { mem.lost = (mem.lost || 0) + mem.dt; if (mem.lost > .6) mem.over = true; want.wild = .2; flap(18, .4, .7); return; } mem.lost = 0;
    const foot = [q.x, q.y - s * .44], jump = mem.was ? Math.hypot(q.x - mem.was[0], q.y - mem.was[1]) / (mem.dt || .016) / W : 0; mem.was = [q.x, q.y]; mem.pace = (mem.pace || 0) + (jump - (mem.pace || 0)) * .08;
    if (mem.stage === 'land') { const high = Math.abs(b.x - foot[0]) > s * .5 ? s * 1.1 : 0; to(foot[0], foot[1] - high, 2.2); want.q = face(.3); want.legs = 1; flap(19, .55, .65); if (gap() < s * .16 && !high) stage('sit'); else if (mem.st > 6) mem.over = true; }
    else { want.pin = foot; want.tight = true; want.legs = 1; want.turn = 3; if ((mem.look = (mem.look || 0) - mem.dt) < 0) { mem.look = rand(1.2, 2.6); mem.yaw = rand(-.3, .9); mem.roll = rand(-.12, .12); } want.q = face(mem.yaw, mem.roll); Math.sin(T * .8) > .6 ? flap(7, .8, .6) : flap(1.9, .95, .5); if (mem.st > 9 || mem.pace > .55) mem.over = true; }
  } },
  // The finger went away: no fright, just lift off and float to one side.
  drift: { secs: 2.6, step() {
    mem.side ??= b.x < W / 2 ? 1 : -1; mem.x ??= clamp(b.x + mem.side * W * .16, W * .1, W * .9); mem.y ??= clamp(b.y - H * .12, H * .12, floor * .7);
    to(mem.x, mem.y, 1.5); want.size = flySize() * .85; want.wild = .5; want.q = sideways(b.vx, b.vy); T % 1.3 > .95 ? flap(4, .4, .15) : flap(17, .4, .75);
  } },
  // An open hand: dance round it, then drop in to the palm to see if it gets caught.
  play: { secs: 1e9, step() {
    const p = mem.hand && mem.hand.palm; if (!p) { flap(18, .4, .75); want.wild = .4; return; }
    const lag = 1 - Math.exp(-mem.dt * 1.6), s = U * flySize(); mem.cx = (mem.cx ?? p.x) + (p.x - (mem.cx ?? p.x)) * lag; mem.cy = (mem.cy ?? p.y) + (p.y - (mem.cy ?? p.y)) * lag;
    mem.t = (mem.t ?? 0) + mem.dt; mem.cup = mem.hand.over ? (mem.cup ?? 0) + mem.dt : 0;
    if (mem.hand.over && mem.cup < 2.6 && mem.t > 1) { to(p.x, p.y - p.r * .3, 3.4); want.size = flySize() * .8; want.wild = .12; want.q = mul(spin(0, 0, 1, .2 * Math.sin(T * 2)), FRONT); flap(13, .5, .6); mem.dip = T; return; }
    if (mem.t % 7 > 5) { to(p.x, p.y - p.r * .4, 3.2); want.q = sideways(b.vx, b.vy); flap(20, .4, .75); want.size = flySize() * .85; want.wild = .2; return; }
    mem.a = (mem.a ?? Math.atan2(b.y - p.y, b.x - p.x)) + mem.dt * 1.75 * (mem.turnway ??= Math.random() < .5 ? 1 : -1);
    const d = p.r * 3.1 + s * .7, depth = Math.sin(mem.a);           // smaller while it is round the back
    to(clamp(mem.cx + Math.cos(mem.a) * d, s, W - s), clamp(mem.cy - p.r + Math.sin(mem.a) * d * .72, s, floor - s * .4), 3.6);
    want.behind = depth < -.25; want.size = flySize() * (.82 + .18 * depth); want.wild = .35; want.q = sideways(b.vx, b.vy); T % 2.2 > 1.75 ? flap(4, .4, .15) : flap(21, .4, .8);
  } },
  // Shut inside a fist: shrink into the palm and disappear.
  caught: { secs: 1e9, step() {
    const p = mem.hand && mem.hand.palm; if (p) want.pin = [p.x, p.y]; want.size = flySize() * .08; want.grow = 9; want.turn = 4; want.behind = true; flap(24, .7, .5); if (T > .32) b.hidden = true;
  } },
  // The hand opens: out it comes, tiny at first, and flutters up.
  free: { secs: 2.4, step() {
    const p = mem.hand && mem.hand.palm; if (T < .05 && p) { b.x = p.x; b.y = p.y; b.vx = b.vy = 0; } b.hidden = false; want.behind = T < .3; mem.x0 ??= b.x; mem.y0 ??= b.y;
    const k = clamp(T / 1.8, 0, 1); want.size = flySize() * (.15 + .85 * k); want.grow = 6;
    to(clamp(mem.x0 + Math.sin(T * 4.2) * W * .07, W * .06, W * .94), Math.max(H * .12, mem.y0 - H * .34 * k - H * .05), 3); want.q = mul(spin(0, 0, 1, Math.sin(T * 4.2) * .3), FRONT); flap(24, .4, .9);
  } },
  // Two fingers in a V: loops just above them.
  trick: { secs: 7, step() {
    const p = mem.hand && mem.hand.palm; if (p && !mem.go) { mem.R = clamp(p.r * 1.7, H * .09, H * .15); mem.c = [clamp(p.x, mem.R * 1.6, W - mem.R * 1.6), Math.max(mem.R * 1.45, p.y - p.r * 3.5 - mem.R * 1.3)]; }
    if (!mem.c) return; const [cx, cy] = mem.c, r = mem.R; want.size = flySize() * .8;
    if (!mem.go) { to(cx, cy + r, 3); want.q = sideways(U, 0); flap(21, .4, .8); want.wild = .2; if (gap() < U * .12 || T > 2.5) { mem.go = true; mem.a = 0; } return; }
    mem.a += (4.6 - 1.4 * (1 - Math.cos(mem.a)) / 2) * mem.dt; if (mem.a > Math.PI * 4) { mem.over = true; return; }
    want.pin = [cx + r * Math.sin(mem.a), cy + r * Math.cos(mem.a)]; want.q = mul(spin(1, 0, 0, .3), mul(spin(0, 0, 1, mem.a), SIDE)); want.turn = 16; flap(24, .4, .85);
  } },
  // Finger and thumb in a ring: line up, go through the hole, on into the distance, and come back round.
  through: { secs: 9, step() {
    if (mem.hand && mem.hand.hole && !(mem.p > 1)) mem.h = mem.hand.hole; const h = mem.h; if (!h) { flap(18, .4, .7); return; }
    mem.p ??= 0; mem.st = (mem.st || 0) + mem.dt; const step = n => { mem.p = n; mem.st = 0; }, fit = Math.min(flySize(), h.r * .6 / U), s = U * flySize();
    if (mem.p === 0) { mem.d ??= Math.sign(h.x - (mem.hand && mem.hand.palm ? mem.hand.palm.x : W / 2)) || 1; if (h.x + mem.d * (h.r * 2 + s * 1.2) < s || h.x + mem.d * (h.r * 2 + s * 1.2) > W - s) mem.d *= -1; to(clamp(h.x + mem.d * (h.r * 2 + s * 1.2), s, W - s), h.y - s * .2, 3); want.size = flySize() * .85; want.wild = .15; want.q = sideways(b.vx, b.vy); flap(21, .4, .8); if (gap() < U * .14 || mem.st > 2.2) { mem.from = [b.x, b.y]; step(1); } }
    else if (mem.p === 1) { const k = Math.min(1, mem.st / .8), e = k * k * (3 - 2 * k); want.pin = [mem.from[0] + (h.x - mem.from[0]) * e, mem.from[1] + (h.y - mem.from[1]) * e]; want.size = fit; want.grow = 7; want.turn = 8; want.q = AWAY; flap(24, .45, .7); if (mem.st > 1.15) step(2); }
    else if (mem.p === 2) { want.pin = [h.x + Math.sin(mem.st * 5) * h.r * .22, h.y - h.r * .2 * mem.st]; want.behind = true; want.size = fit * .16; want.grow = 2; want.q = AWAY; flap(22, .45, .7); if (mem.st > 1.7) { b.hidden = true; step(3); } }
    else { if (b.hidden) { b.hidden = false; b.x = clamp(h.x - mem.d * W * .24, W * .12, W * .88); b.y = H * .22; b.vx = b.vy = 0; } to(clamp(h.x - mem.d * W * .14, W * .1, W * .9), H * .3, 1.4); want.size = flySize() * .9; want.grow = 1.5; want.wild = .4; want.q = FRONT; flap(20, .4, .8); if (mem.st > 2.6) mem.over = true; }
  } },
  show: { secs: 13, step() {
    if (mem.side === undefined) { mem.side = false; mem.t = 5; }
    if (!look.drag && (mem.t -= mem.dt) < 0) { mem.side = !mem.side; mem.t = 5; mem.turned = T; }
    const busy = T - (mem.turned ?? -9) < 1.3 || T < 1; want.turn = 2.6; want.wild = 0;
    to(W / 2, floor / 2, 2.4); want.size = flySize(); want.cz = mem.side ? .43 : .12; want.cy = mem.side ? .13 : .05; want.legs = mem.side ? 1 : 0;
    want.q = mul(spin(0, 1, 0, look.yaw + Math.sin(T * .7) * .07), mul(spin(1, 0, 0, look.pitch), mem.side ? SIDE : TOP));
    busy ? flap(15, .62, .7) : flap(2.3, mem.side ? 1.13 : .34, .36);
  } }
};

const SIGNS = { land: 'friend', play: 'play', loop: 'trick', ring: 'through' }, BUSY = ['drift', 'free', 'trick', 'through'], HANDS = ['friend', 'play', 'trick', 'through', 'caught', 'free', 'drift'];
let you = null, since = 0;                   // you: { x, y, w, seats } for a person in view, or null
let spent = null, spentAt = 0, clock = 0;    // a trick runs once per showing, then again if the sign stays up
function begin(name) { b.hidden = false; act = name; T = 0; mem = { hand: mem.hand, right: mem.right, dt: mem.dt || 0 }; look.yaw = look.pitch = 0; onAct(name, chosen); }
function choose(name) { chosen = name; if (name === 'auto') { queue = []; next(); } else begin(name); }
function next() {
  if (!queue.length) queue = ['far', 'hello', 'loop', 'far', 'glide', 'walk', 'rest', 'show'].sort(() => Math.random() - .5);
  if (you && act !== 'visit' && ++since > 2) { since = 0; begin('visit'); return; }
  begin(act === 'fly' && T > 1 ? queue.pop() : 'fly');   // always takes off for a flight in between
}
// hand: null, or { sign, calm, caught, over, palm {x,y,r}, perch {x,y}, hole {x,y,r} } in picture units
function live(dt, hand = null, person = null) {
  you = person;
  T += dt; clock += dt; mem.dt = dt; if (hand) mem.hand = hand; const sign = hand && hand.sign; gone = sign || (hand && hand.caught) ? 0 : gone + dt;
  if (spent && (sign !== spent || clock - spentAt > 4)) { if (sign !== spent) spentAt -= dt * 8; if (clock - spentAt > 4) spent = null; }
  if (chosen === 'auto') {
    if (hand && hand.caught) { if (act !== 'caught') begin('caught'); }
    else if (act === 'caught') begin('free');
    else if (act === 'friend' && (mem.stage === 'sit' || mem.stage === 'land') && (gone > .2 || (sign && sign !== 'land'))) begin(sign ? SIGNS[sign] : 'drift');
    else if (sign && !BUSY.includes(act)) { const to = sign === spent ? 'play' : SIGNS[sign]; if (act !== to) begin(to); }
    else if (HANDS.includes(act) && !BUSY.includes(act) && gone > 1.2) next();
  }
  Object.assign(want, { x: b.x, y: b.y, speed: 0, size: flySize(), grow: 1.8, q: b.q, turn: 5, legs: 0, gait: 0, wild: 0, pin: null, tight: false, behind: false, cy: .05, cz: .1 });
  ACTS[act].step();
  if (BUSY.includes(act) && (T > ACTS[act].secs || mem.over)) { if (act === 'trick') spent = 'loop'; if (act === 'through') spent = 'ring'; spentAt = clock; begin(sign && sign !== spent ? SIGNS[sign] : sign ? 'play' : 'fly'); }
  else if (T > ACTS[act].secs || mem.over) { if (chosen === 'auto') next(); else if (mem.over || act === 'far') begin(act); }

  const near = r => 1 - Math.exp(-dt * r), px = b.x, py = b.y;
  if (want.pin) { { const k = near(want.tight ? 26 : 9); b.x += (want.pin[0] - b.x) * k; b.y += (want.pin[1] - b.y) * k; } b.vx = (b.x - px) / (dt || 1); b.vy = (b.y - py) / (dt || 1); }
  else {
    const dx = want.x - b.x, dy = want.y - b.y, d = Math.hypot(dx, dy) || 1, v = Math.min(want.speed, d * 3), w = want.wild * U * .5;
    const ax = dx / d * v + (Math.sin(T * 2.9) + Math.sin(T * 4.7 + 1)) * w * .32, ay = dy / d * v + (Math.sin(T * 3.7 + 2) + Math.sin(T * 6.1)) * w * .42;
    b.vx += (ax - b.vx) * near(4); b.vy += (ay - b.vy) * near(4); b.x += b.vx * dt; b.y += b.vy * dt;
  }
  b.behind = want.behind;
  if (you && !HANDS.includes(act) && !(act === 'visit' && mem.stage !== 'look')) {      // never across anyone's face
    const rx = you.w * .8 + U * b.size, ry = you.w * 1.05 + U * b.size * .8, dx = (b.x - you.x) / rx, dy = (b.y - you.y) / ry, d = Math.hypot(dx, dy) || .01; if (d < 1) { const k = near(5) * (1 - d) / d; b.x += dx * rx * k; b.y += dy * ry * k; }
  }
  { const s = U * b.size; b.x = clamp(b.x, s * .8, W - s * .8); b.y = clamp(b.y, s * .7, H - s * .2); }   // never out of the picture
  if (Math.hypot(b.vx, b.vy) > U * .25) {    // turn towards travel and lean into the turn
    const a = Math.atan2(-b.vy, b.vx), d = Math.atan2(Math.sin(a - b.head), Math.cos(a - b.head)), k = near(4);
    b.head += d * k; b.bank += (clamp(-d * 1.1, -.75, .75) - b.bank) * near(5);
  } else b.bank += -b.bank * near(3);
  b.q = slerp(b.q, want.q, near(want.turn)); const n = Math.hypot(...b.q); b.q = b.q.map(v => v / n);
  b.size = Math.min(flySize(), b.size * Math.pow(want.size / b.size, near(want.grow)));
  for (const k of ['mid', 'amp']) b[k] += (want[k] - b[k]) * near(6);
  for (const k of ['rate', 'legs', 'gait', 'cy', 'cz']) b[k] += (want[k] - b[k]) * near(5);
  b.phase += b.rate * dt; b.walk += dt * 9;
}
function paint(t) {
  const unit = U * b.size, air = 1 - b.legs, lift = Math.min(1, b.rate / 16) * b.amp;
  bug.draw({ m: matrix(b.q), centre: [0, b.cy, b.cz], x: b.hidden ? -9 * W : b.x, y: b.y + unit * .13 * air * lift * Math.cos(b.phase) - unit * .012 * b.gait * Math.abs(Math.sin(b.walk)), unit,
    wing: Math.min(1.52, b.mid + b.amp * Math.sin(b.phase)), lag: Math.cos(b.phase) * Math.min(1.6, .3 + b.rate / 14) * Math.min(1, b.amp * 1.6), time: t, legs: b.legs, walk: b.walk, gait: b.gait });
}
return { b, look, resize, begin, choose, live, paint, swapView() { mem.t = 0; }, get act() { return act; }, get stage() { return mem.stage; }, get chosen() { return chosen; }, get unit() { return U * b.size; }, get U() { return U; } };
}
