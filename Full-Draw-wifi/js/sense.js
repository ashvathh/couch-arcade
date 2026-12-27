// Reads one person's movement from joint positions, using only what a laptop camera sees well: head to hips.
// Everything is in the person's own frame, in metres, with x to their right and y up. No 3D or page code here.
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, hyp = Math.hypot;
export const JOINT = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
const GO = 1.45;                 // metres a second: slower than this is not a stroke

class Hand {
  constructor(side) { this.side = side; this.s = side === 'R' ? 1 : -1; this.clear(); }
  clear() { Object.assign(this, { x: 0, y: -.4, z: 0, vx: 0, vy: 0, vz: 0, v: 0, a: .45, r: .8, vis: 0, sure: true, at: 0, log: [], seg: null, wait: null, last: null, shut: 0, spun: -9, armed: true, pAt: -9, top: -9, topT: -9, low: -9, ex: 0, ey: -.2, far: 0, hang: -.38, calm: 0 }); }
}

export class Sense {
  constructor(emit) { this.emit = emit; this.hand = 'R'; this.gain = 1; this.L = new Hand('L'); this.R = new Hand('R'); this.reset(); }
  reset() { this.L.clear(); this.R.clear(); this.m = 0; this.home = null; this.poses = {}; this.point = null; this.good = this.climbs = 0; this.x = this.lean = this.crouch = this.rise = this.run = this.slip = this.near = 0; this.jumping = 0; this.jumpV = 0; this.was = 0; this.pump = { log: [], side: 0, beats: [], hi: .05 }; this.seen = 0; this.top = null; }
  // stand here: the middle, and how tall "standing" is
  recentre() { this.home = null; }

  // o: 33 joints x 7 numbers (picture x, y, z, world x, y, z, visibility). as: picture width / height. at: when the picture was taken, in seconds.
  feed(o, as, at) {
    const J = JOINT, px = i => -o[i * 7] * as, py = i => -o[i * 7 + 1], vis = i => o[i * 7 + 6], w = (i, k) => o[i * 7 + 3 + k];
    if (Math.min(vis(J.lSh), vis(J.rSh)) < .4) { this.good = Math.max(0, this.good - 2); return false; }
    const dt = cl(at - this.was, .004, .25), gap = at - this.was > .3 || at <= this.was; this.was = this.seen = at;
    const S = { x: (px(11) + px(12)) / 2, y: (py(11) + py(12)) / 2 }, H = { x: (px(23) + px(24)) / 2, y: (py(23) + py(24)) / 2 }, hips = Math.min(vis(23), vis(24)) > .4 && Math.min(py(23), py(24)) > -1.04;
    // ---- the ruler: shoulders to hips is about half a metre, however you turn
    const len = hips ? hyp(S.x - H.x, S.y - H.y) / .50 : hyp(S.x - px(0), S.y - py(0)) / .27; if (!(len > .06)) return false;
    this.m = this.m ? lerp(this.m, len, 1 - Math.exp(-dt * (len > this.m ? 2.6 : 1.1))) : len; const m = this.m; this.hips = hips; this.good = Math.min(40, this.good + 1);
    this.midX = S.x; this.midY = S.y; this.body(S, H, hips, px(0), at, dt);
    for (const h of [this.L, this.R]) this.arm(h, h.side === 'L' ? [11, 13, 15] : [12, 14, 16], { px, py, vis, w }, S, at, dt, gap);
    this.punches(at, dt); this.pairs(at); this.running(at, dt, S); this.holds(at, dt, py(0) - S.y); return true;
  }

  body(S, H, hips, nx, at, dt) {
    const m = this.m, mx = hips ? S.x * .4 + H.x * .6 : S.x, h = this.home ||= { x: mx, y: S.y, hy: H.y, m, n: 0, hx: nx };
    // the first moments set the middle; after that it only follows slowly
    if (h.n < 14) { const k = 1 / ++h.n; h.x = lerp(h.x, mx, k); h.y = lerp(h.y, S.y, k); h.hy = lerp(h.hy, H.y, k); h.m = lerp(h.m, m, k); h.hx = lerp(h.hx, nx, k); }
    // a duck is not a new way of standing, unless it lasts
    const rise = (S.y - h.y) / m, hr = hips ? (H.y - h.hy) / m : rise; this.jumpV = lerp(this.jumpV, (rise - this.rise) / dt, .6); this.rise = rise;
    if (h.n >= 14 && !this.jumping && Math.abs(this.jumpV) < .25) { this.low = rise < -.07 ? (this.low || 0) + dt : 0; const k = 1 - Math.exp(-dt * (rise > 0 ? 1.3 : this.low > 3.5 ? .7 : this.low ? .02 : .4)); h.y = lerp(h.y, S.y, k); h.hy = lerp(h.hy, H.y, k); h.x = lerp(h.x, mx, 1 - Math.exp(-dt * .03)); h.m = lerp(h.m, m, k); }
    h.hx = lerp(h.hx, nx, 1 - Math.exp(-dt * .55));
    const soft = 1 - Math.exp(-dt * 20); this.x = lerp(this.x, cl((mx - h.x) / m / .45, -1.3, 1.3), soft); this.lean = lerp(this.lean, hips ? cl(Math.atan2(S.x - H.x, Math.max(.05, S.y - H.y)) / .36, -1.3, 1.3) : 0, soft);
    this.slip = lerp(this.slip, cl((nx - h.hx) / m / .17, -1.3, 1.3), 1 - Math.exp(-dt * 26)); this.near = m / h.m;
    this.crouch = lerp(this.crouch, cl((-rise - .07) / .20), 1 - Math.exp(-dt * 16)); this.jumpH = cl(rise * 2);
    // a jump lifts shoulders and hips together, quickly
    if (this.low > .5) this.stood = at; if (!this.jumping && rise > (at - (this.stood || -9) < .7 ? .11 : .055) && hr > .035 && this.jumpV > .55 && at - (this.jAt || -9) > .55) { this.jumping = 1; this.jAt = at; this.emit('jump', { power: cl(this.jumpV / 1.7, .3, 1), at }); }
    if (this.jumping && (rise < .03 && at - this.jAt > .2 || at - this.jAt > 1)) this.jumping = 0;
  }

  arm(h, [s, e, w], P, S, at, dt, gap) {
    const m = this.m, sx = (P.px(s) - S.x) / m, sy = (P.py(s) - S.y) / m, ex = (P.px(e) - S.x) / m, ey = (P.py(e) - S.y) / m; let x = (P.px(w) - S.x) / m, y = (P.py(w) - S.y) / m;
    // a wrist lost to blur or out of the picture: carry on along the forearm from the elbow
    const v = P.vis(w), sure = v > .18 && P.py(w) > -1.03; if (!sure) { x = ex + (ex - sx) * .9; y = ey + (ey - sy) * .9; }
    const arm = Math.max(.2, hyp(P.w(w, 0) - P.w(e, 0), P.w(w, 1) - P.w(e, 1), P.w(w, 2) - P.w(e, 2)) + hyp(P.w(e, 0) - P.w(s, 0), P.w(e, 1) - P.w(s, 1), P.w(e, 2) - P.w(s, 2))), z = -(P.w(w, 2) - P.w(s, 2));
    const a = hyp(x - ex, y - ey) + hyp(ex - sx, ey - sy), r = hyp(P.w(w, 0) - P.w(s, 0), P.w(w, 1) - P.w(s, 1), P.w(w, 2) - P.w(s, 2)) / arm; h.vis = v;
    if (gap || sure !== h.sure) { Object.assign(h, { x, y, z, a, r, sure, ex, ey, vx: 0, vy: 0, vz: 0, v: 0, va: 0, seg: null }); h.log.length = 0; h.at = at; return; }
    let vx = (x - h.x) / dt, vy = (y - h.y) / dt; const raw = hyp(vx, vy); if (raw > 16 && !h.skip) { h.skip = 1; return; } h.skip = 0; // one wild frame is a tracking slip
    vx = lerp(h.vx, vx, .72); vy = lerp(h.vy, vy, .72); h.vz = lerp(h.vz, (z - h.z) / dt, .5); h.va = lerp(h.va || 0, (a - h.a) / dt, .7); h.vr = lerp(h.vr || 0, (r - h.r) / dt, .6);
    Object.assign(h, { x, y, z, a, r, vx, vy, ex, ey, sure, v: hyp(vx, vy) }); h.far = Math.max(lerp(h.far, h.v, .12), h.v); h.log.push({ t: at, x, y, z, a, r, v: h.v, vy }); while (h.log.length > 2 && at - h.log[0].t > .8) h.log.shift(); this.stroke(h, at); this.roll(h, at); h.at = at;
  }

  // One movement of the hand is one stroke, told at its fastest moment. Drawing back is not a stroke.
  stroke(h, at) {
    const g = h.seg, v = h.v, go = this.soft ? GO * .38 : GO; if (h.wait && at > h.wait.until) { const q = h.wait; h.wait = null; if (q.pk > 2.9 && !q.idle) this.tell(h, q); }
    if (g) {
      const dot = (h.vx * g.vx + h.vy * g.vy) / Math.max(.01, v * g.pk); if (!g.done) { g.x1 = h.x; g.y1 = h.y; g.way += v * (at - g.lt); }
      g.lt = at; if (v > g.pk && dot > -.2) { g.pk = v; g.vx = h.vx; g.vy = h.vy; g.pt = at; }
      if (!g.done && (v < g.pk * .74 || dot < 0 || at - g.t0 > .55)) { g.done = 1; this.finish(h, g, at); }
      if (v < go * .75 || dot < 0 && v > go * .6) h.seg = null; else return;
    }
    if (v > go && !h.seg) { const b = h.log[Math.max(0, h.log.length - 3)]; h.seg = { t0: at, x0: b.x, y0: b.y, z0: b.z, x1: h.x, y1: h.y, pk: v, vx: h.vx, vy: h.vy, pt: at, lt: at, way: 0 }; if (h.wait && h.vx * h.wait.vx + h.vy * h.wait.vy < 0) h.wait.idle = 1; }
  }
  finish(h, g, at) {
    const reach = hyp(g.x1 - g.x0, g.y1 - g.y0); if (this.soft ? reach < .07 : reach < .13 || g.pk * this.gain < 2.3) return; const X0 = h.s * g.x0, VX = h.s * g.vx / g.pk, VY = g.vy / g.pk; let kind, wind = 0;
    if (VY < -.62 && g.y0 > -.04) kind = 'over'; else if (VY < -.8) { kind = 'drop'; wind = 1; } else if (VY > .78) { kind = 'up'; wind = g.y1 > .02 ? 1 : .6; } else if (VX < 0) { kind = 'fore'; if (X0 < .21) wind = .8; } else { kind = 'back'; if (X0 > .06) wind = .8; }
    // coming back to rest after a stroke goes the other way, more slowly
    const l = h.last, back = l && at - l.at < .62 && l.vx * g.vx + l.vy * g.vy < 0 && g.pk < l.pk * .8, q = { ...g, kind, wind, reach, at: g.pt }; if (back) { this.emit('windup', { ...this.tale(h, q), kind, wind: 1, back: 1, high: g.y1 > .10 }); return; }
    h.recent = q; this.emit('windup', { ...this.tale(h, q), kind, wind, high: g.y1 > .10 }); if (this.soft && kind !== 'up' && !wind) return this.tell(h, q); if (kind === 'drop' || kind === 'up' && g.y1 > .02) return;
    if (wind) { q.until = at + .20; h.wait = q; return; } this.tell(h, q);
  }
  tell(h, q) {
    h.wait = null; h.last = { at: q.at, pk: q.pk, vx: q.vx, vy: q.vy }; this.emit('swing', this.tale(h, q));
  }
  // how fast, which way and from where
  tale(h, q) {
    const n = q.pk || 1; q.pk = Math.min(q.pk, 10); return { hand: h.side, power: cl((q.pk * this.gain - 1.7) / 4.6, .06, 1), speed: q.pk * this.gain, dx: cl(q.vx / n, -1, 1), dy: cl(q.vy / n, -1, 1), dz: h.vz, x: q.x1 * 2, y: q.y1 * 2, lo: Math.min(...h.log.map(p => p.y)) * 2, hi: Math.max(...h.log.map(p => p.y)) * 2, across: (q.x1 - q.x0) * 2, side: q.kind, type: q.kind === 'over' ? 'over' : q.y0 < -.24 && q.vy / n > .45 ? 'under' : q.kind === 'back' ? 'back' : 'fore', at: q.at };
  }

  // Rolling a ball: the arm hangs, then swings through and up in front of you.
  roll(h, at) {
    const L = h.log; // how low this hand hangs, which depends on the camera's angle as much as on the arm
    h.calm = h.v < .3 && h.y < -.17 ? h.calm + at - h.at : 0; if (h.calm > .3) h.hang += (cl(h.y, -.52, -.22) - h.hang) * .12; else if (h.y < h.hang) h.hang = Math.max(-.52, h.y); const low = Math.max(-.30, h.hang + .10); if (h.y < low) { if (at - h.low > .12) h.lowFrom = at; h.low = at; } if (this.soft || h.low - (h.lowFrom ?? at) < .13) return; if (at - h.spun < 1.1 || at - h.low > .45) return; let b = null; for (const p of L) if (at - p.t < .5 && (!b || p.y < b.y)) b = p; if (!b || b.y > low + .01) return;
    const o = h.side === 'L' ? this.R : this.L, up = h.y - b.y, ahead = h.z > .20 && h.r > .78; if (o.vy > .5 && o.y > o.hang + .05) return; if (up > .11 && h.vy > .55 && ahead && h.y < .30 && (up > .26 || h.vy < 2.2)) { // how fast it came through, and how far it curled across
      let pk = 0, x0 = b.x; for (let i = 3; i < L.length; i++) { const p = L[i], q = L[i - 3]; if (at - p.t < .34 && p.t - q.t < .3) pk = Math.max(pk, hyp(p.x - q.x, p.y - q.y, p.z - q.z) / (p.t - q.t)); } const back = L[0]; for (const p of L) if (p.t < b.t && p.z < back.z) x0 = p.x; h.spun = at; h.seg = h.wait = null; this.emit('release', { hand: h.side, toss: true, type: 'under', power: cl((pk * this.gain - 1.3) / 3.4, .1, 1), speed: 1.9 + cl((pk * this.gain - 1.3) / 3.4, .06, 1) * 4, dx: cl(h.vx / Math.max(1.4, pk), -1, 1), dy: cl(h.vy / Math.max(1.4, pk), 0, .8), dz: 1, x: h.x * 2, y: h.y * 2, lo: b.y * 2, hi: h.y * 2, across: (h.x - x0) * 2, pk: pk * this.gain, at }); }
  }

  // A punch: the fist goes out and comes back. Seen from a low laptop camera, going out looks like climbing up the picture, and pulling back stretches the arm downwards, so the climb is what counts.
  // From chest height the fist hardly climbs and the arm just straightens; that is read too, until climbing punches have been seen.
  punches(at) {
    const H = [this.L, this.R], line = this.high ? cl(this.high * .5 - .125, -.125, .12) : this.climbs > 2 ? .08 : -.125, look = H.map(h => { let r = 9, a = 0, y = 9, lo = h, top = -9, vy = 0, v = 0; for (const p of h.log) { const old = at - p.t; if (old < .45) { r = Math.min(r, p.r); a = Math.max(a, p.a); } if (old < .27) y = Math.min(y, p.y); if (old < .35) top = Math.max(top, p.y); if (old < .55 && p.t > h.topT && p.y <= (lo === h ? 9 : lo.y)) lo = p; } for (const p of h.log) if (p.t > (lo.t ?? at)) { v = Math.max(v, p.v); vy = Math.max(vy, p.vy || 0); } return { grow: h.r - r, drop: a - h.a, y, lo, rise: h.y - lo.y, fell: top - h.y, vy, v }; });
    H.forEach((h, i) => {
      const q = look[i], o = look[1 - i], w = H[1 - i], since = at - h.pAt;
      if (!h.armed) { if (h.y > h.top) { h.top = h.y; h.topT = at; } if (since > .12 && (h.y < h.top - .11 || !h.climb && (h.r < .76 || since > .9))) h.armed = true; else return; } if (since < .2 || !h.sure || h.y < -.30) return;
      // both fists coming up together is a guard, not a punch
      let was = w.y; for (const p of w.log) if (p.t <= (q.lo.t ?? at)) was = p.y; const guard = w.y - was > .5 * q.rise && w.vy > -.3 && Math.abs(w.y - h.y) < .32;
      const climb = !guard && q.rise > .15 && q.vy > .8 && h.r > .66 && (h.y > Math.max(line, .04) ? h.vy > .35 : h.y > -.12 && h.vy < q.vy * .12 && h.r > .76 && q.rise > .19);
      const straight = !climb && !(this.climbs > 2) && q.fell < .10 && q.grow > .15 && h.r > .74 && h.vr > .7 && h.vy > -.4 && (h.vy > .7 || q.drop > .10 || h.v > 1.4) && (w.vy < -.5 || q.grow > o.grow * 1.12) && !(w.v > 2.4 && h.v < w.v * .6 && w.vy > -1.2);
      const wide = !climb && since > .34 && -h.s * h.vx > 2 && Math.abs(h.vx) > Math.abs(h.vy) * 1.3 && q.fell < .22 && h.r > .74 && h.y < .3 && q.y > -.36 && h.y > -.27 && h.vr > -1.6 && h.v > w.v; if (!climb && !straight && !wide) return;
      if (climb) this.climbs = Math.min(9, (this.climbs || 0) + 1); h.armed = false; h.climb = climb; h.top = h.y; h.topT = h.pAt = at; const v = Math.max(h.v, climb ? q.v : 0); this.emit('punch', { hand: h.side, straight: climb || straight, y: h.y, level: h.y + cl(h.vy, -2, 2.5) * (climb ? 0 : .05) > (wide ? Math.max(line, -.09) : line) ? 'head' : 'body', power: cl(Math.max((v - .6) / 3.4, (h.vr - .5) / 4.2, (-(h.va || 0) - .8) / 4.2) * Math.max(1, this.gain), .25, 1), at });
    });
  }

  // both hands together: bump, set and bat
  pairs(at) {
    const L = this.L, R = this.R, near = hyp(L.x - R.x, L.y - R.y) < .30, up = (L.vy + R.vy) / 2, y = (L.y + R.y) / 2, k = 2; if (at - (this.t2 || -9) > .45) { if (near && y < .02 && up > .75) { this.t2 = at; this.emit('bump', { power: cl(up / 2.4, .25, 1), dx: cl((L.vx + R.vx) / 4, -1, 1), at }); } else if (L.y > .04 && R.y > .04 && up > .7) { this.t2 = at; this.emit('set', { power: cl(up / 2.2, .25, 1), dx: cl((L.vx + R.vx) / 4, -1, 1), at }); } }
    const both = Math.min(L.v, R.v); if (at - (this.t3 || -9) > .5 && near && both > 1.6 && Math.sign(L.vx) === Math.sign(R.vx) && Math.abs(L.vx + R.vx) > 2.1) { this.t3 = at; this.emit('bat', { power: cl((both - 1.3) / 3), dir: Math.sign(L.vx + R.vx), dy: cl((L.vy + R.vy) / 4, -1, 1), at }); }
    const hit = at - Math.max(L.pAt, R.pAt) < .3; // throwing a punch opens your guard
    this.guardHead = !hit && L.y > -.17 && R.y > -.17 && L.y < .36 && R.y < .36 && Math.abs(L.x) < .34 && Math.abs(R.x) < .34 && L.y > L.ey + .06 && R.y > R.ey + .06; this.guardBody = !hit && !this.guardHead && L.y < -.07 && R.y < -.07 && L.y > -.42 && R.y > -.42 && Math.abs(L.x) < .24 && Math.abs(R.x) < .24 && L.z > .10 && R.z > .10; this.handsUp = L.y > .12 && R.y > .12;
  }

  // Running on the spot, from pumping arms and bobbing shoulders. Knees are a bonus, never needed.
  running(at, dt, S) {
    const p = this.pump, L = this.L, R = this.R; this.avgY = this.avgY === undefined || this.avgY === null ? S.y : lerp(this.avgY, S.y, 1 - Math.exp(-dt * 3)); const bob = (S.y - this.avgY) / this.m, d = (L.y - R.y) * .8 + (L.z - R.z) * .25; p.mid = p.mid === undefined ? d : lerp(p.mid, d, 1 - Math.exp(-dt * 2.2)); const s = d - p.mid; p.hi = Math.max(p.hi * Math.exp(-dt * .9), Math.abs(s)); p.log.push({ t: at, s, bob }); while (p.log.length && at - p.log[0].t > 1.2) p.log.shift();
    const thr = Math.max(.022, p.hi * .32); if (s > thr && p.side <= 0) { p.side = 1; this.beat(at); } else if (s < -thr && p.side >= 0) { p.side = -1; this.beat(at); }
    p.beats = p.beats.filter(t => at - t < 1.0); const n = p.beats.length; let v = 0; if (n > 2) { const c = (n - 1) / Math.max(.3, at - p.beats[0]), g = p.beats.slice(1).map((t, i) => t - p.beats[i]), mean = g.reduce((a, b) => a + b, 0) / g.length, even = g.every(x => x < mean * 2.1 && x > mean * .4); let amp = 0, bb = 0; for (const q of p.log) { amp = Math.max(amp, Math.abs(q.s)); bb = Math.max(bb, Math.abs(q.bob)); } if (even && at - p.beats[n - 1] < .55) v = cl(c / 5.2) * cl(.45 + amp * 3.2 + bb * 6, .5, 1.25); }
    this.run = lerp(this.run, v, 1 - Math.exp(-dt * (v > this.run ? 7 : 4)));
  }
  beat(at) { this.pump.beats.push(at); this.emit('step', { at }); }

  // Poses you hold, and the raised hand that points at the menus.
  holds(at, dt, head) {
    const L = this.L, R = this.R, top = head / this.m, up = h => h.vis > .3 && h.y > top + .06, both = up(L) && up(R); this.armUp = { L: up(L), R: up(R) };
    const cross = !both && Math.min(L.vis, R.vis) > .3 && R.x - L.x < -.12 && L.x > .04 && R.x < -.04 && L.y > L.ey - .07 && R.y > R.ey - .07 && Math.min(L.y, R.y) > -.19 && Math.max(L.y, R.y) < .22 && Math.abs(L.y - R.y) < .17 && R.x - L.x > -.62; this.hold('both', both, at, .9); this.hold('cross', cross && (!this.strict || R.x - L.x < -.15 && Math.max(L.y, R.y) < .04), at, this.strict ? 1.3 : .8);
    const box = h => ({ x: ((h.x * h.s - .08) / .44) * h.s + (h.s > 0 ? 0 : 1), y: 1 - (h.y + .17) / .42, up: h.vis > .3 && h.y > Math.max(-.28, h.hang + .10), side: h.side }), a = box(R), b = box(L); let c = this.point?.side === 'L' ? b : a; const d = c === a ? b : a; if (!c.up && d.up || d.up && (d === a ? R.y - L.y : L.y - R.y) > .14) c = d;
    this.point = c.up && !both && !cross ? { x: cl(c.x), y: cl(c.y), side: c.side, at } : null;
  }
  hold(k, on, at, need) { const g = this.poses[k] ||= { from: 0, last: -9, done: false, v: 0 }; if (on) { g.from ||= at; g.last = at; } else if (at - g.last > .22) { g.from = 0; g.done = false; } const v = g.from && !g.done ? (at - g.from) / need : 0; g.v = v > .15 ? Math.min(1, v) : 0; if (on && v >= 1) { g.done = true; g.v = 0; this.emit('pose', { pose: k, at }); } }
}
