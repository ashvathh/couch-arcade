// Reading an archer from a webcam: one hand points the bow, the other pulls the string.
// The tracker sees the pointing hand well at all times. The string hand disappears behind it or beside the face,
// so a draw is taken as "both arms are up", and only a hand that is plainly still at the bow holds it back.
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, hyp = Math.hypot;

class Euro { // steady when still, quick when moving
  constructor(min, beta) { this.min = min; this.beta = beta; this.x = null; this.dx = 0; }
  set(x) { this.x = x; this.dx = 0; }
  f(x, dt) {
    if (this.x === null) { this.x = x; return x; }
    const a = c => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
    this.dx += ((x - this.x) / dt - this.dx) * a(1);
    return this.x += (x - this.x) * a(this.min + this.beta * Math.abs(this.dx));
  }
}

export const REACH = { x: .25, y: .20 }; // how far the bow hand moves, in metres, to aim from the middle to the edge

export class Reader {
  constructor(bow = 'L') { this.bow = bow; this.sense = 1; this.zero = null; this.clear(); }
  clear() {
    this.f = { rx: new Euro(.5, .6), ry: new Euro(.5, .6), x: new Euro(.95, 3.2), y: new Euro(.95, 3.2) };
    this.up = false; this.upK = 0; this.string = false; this.x = this.y = 0; this.hx = this.hy = 0; this.near = 0; this.hang = 1; this.speed = 0; this.log = []; this.t = 0; this.sx = null;
  }
  get other() { return this.bow === 'L' ? 'R' : 'L'; }
  // point straight ahead from here on
  center() { this.zero = { x: this.hx, y: this.hy }; this.x = this.y = 0; }

  // Q: the movement reader, after it has read this picture. at: seconds
  feed(Q, at) {
    const dt = cl(at - this.t, .008, .2), gap = at - this.t > .6; this.t = at; if (gap) { const z = this.zero; this.clear(); this.zero = z; this.t = at; }
    const B = Q[this.bow], D = Q[this.other], F = this.f, s = this.other === 'R' ? 1 : -1;
    // the hand is measured from the shoulders; the shoulders are smoothed on their own so they add no shake
    const mx = Q.midX / Q.m, my = Q.midY / Q.m, wx = mx + B.x, wy = my + B.y; const qx = F.rx.f(mx, dt), qy = F.ry.f(my, dt);
    const ox = this.hx, oy = this.hy; this.hx = F.x.f(wx - qx, dt); this.hy = F.y.f(wy - qy, dt); this.speed = lerp(this.speed, hyp(this.hx - ox, this.hy - oy) / dt, .3);
    // is the bow up?
    const raised = B.y > (this.up ? -.27 : -.17); this.upK = cl(this.upK + (raised ? dt / .16 : -dt / .22)); if (!this.up && this.upK >= 1) { this.up = true; } else if (this.up && this.upK <= 0) this.up = false;
    // the string arm: plainly hanging down, plainly still at the bow, or drawn
    const down = D.y < -.25 && D.vis > .5; this.hang = cl(this.hang + (down ? dt / .28 : -dt / .12)); const d = hyp(B.x - D.x, B.y - D.y);
    const at_bow = d < .10 && D.vis > .84 && B.vis > .84; this.near = cl(this.near + (at_bow ? dt / .12 : -dt / .15)); this.string = this.up && this.hang < .5;
    const z = this.zero || { x: s * -.17, y: .06 }; const rx = REACH.x / this.sense, ry = REACH.y / this.sense; let x = (this.hx - z.x) / rx, y = (this.hy - z.y) / ry;
    // pushing past the edge drags the middle along, so the aim can never be stuck out of reach
    if (this.zero && this.up) { const push = 1 - Math.exp(-dt * 1.6); if (Math.abs(x) > 1.12) { z.x += (x - Math.sign(x) * 1.12) * rx * push; } if (Math.abs(y) > 1.12) { z.y += (y - Math.sign(y) * 1.12) * ry * push; } }
    this.x = cl(x, -1.15, 1.15); this.y = cl(y, -1.15, 1.15);
    // letting go without a phone: the string hand springs away from the face, outwards
    const X = s * D.x; this.log.push({ t: at, X, y: D.y, v: D.vis }); while (this.log.length > 1 && at - this.log[0].t > .34) this.log.shift(); this.flick = false;
    if (this.string && D.vis > .35 && X > .2 && D.y > -.12) { const L = this.log.filter(q => at - q.t < .3 && q.v > .2), lo = Math.min(...L.map(q => q.X)); if (X - lo > .15 && at - (this.fAt || -9) > .7) { this.flick = true; this.fAt = at; } }
    this.fresh = true; return this;
  }
}

// One person's bow, whatever they are holding: camera, mouse, or a phone with either.
const DRAW = .62;
export class Ctl {
  constructor(input, o = {}) { this.in = input; this.o = o; this.r = new Reader(o.bow || 'L'); this.ax = this.ay = 0; this.pull = 0; this.up = false; this.full = false; this.held = 0; this.log = []; this.cool = 0; this.on = false; this.press = 0; this.wasFull = false; input.read = (Q, at) => { this.r.feed(Q, at); if (this.r.flick && !this.phone && this.pull > .5) this.fire(.17, 1); }; }
  get cam() { return this.in.mode === 'camera'; }
  get phone() { return this.o.phone?.(this) || null; }
  get auto() { return this.o.draw?.() === 'auto'; }
  set bow(s) { if (s !== this.r.bow) { this.r.bow = s; this.r.zero = null; this.r.clear(); } } get bow() { return this.r.bow; }
  set sense(k) { this.r.sense = k; }
  center() { this.r.center(); }
  // where the sight was `age` seconds ago, averaged over a few frames so the jolt of pressing does not count
  was(age) { const t = performance.now() / 1000 - age, L = this.log.filter(q => q.t <= t + .01 && q.t > t - .09); if (!L.length) { const q = this.log.find(q => q.t >= t) || { x: this.ax, y: this.ay }; return { x: q.x, y: q.y }; } return { x: L.reduce((a, q) => a + q.x, 0) / L.length, y: L.reduce((a, q) => a + q.y, 0) / L.length }; }
  // the button went down
  down(age = 0) { if (this.hold) { this.press = 1; return; } this.fire(age); }
  lift(age = 0) { if (!this.press) return; this.press = 0; if (this.pull > .3) this.fire(age); }
  get hold() { return this.o.button?.() === 'hold'; }
  fire(age = 0) {
    if (!this.on || this.cool > 0) return; if (this.pull < .3) { this.onEarly?.(this); return; }
    const a = this.was(Math.min(age, .5)), p = this.pull; this.pull = 0; this.held = 0; this.cool = this.o.reload ?? .55; this.press = 0; this.mouse = 0; this.wasFull = false; this.onFire?.({ x: a.x, y: a.y, pull: p, ctl: this });
  }
  update(dt) {
    const I = this.in, R = this.r; this.cool = Math.max(0, this.cool - dt); let tx, ty, want = 0, cap = 1;
    if (this.cam) {
      this.lost = !I.tracked; this.up = R.up && I.tracked; tx = R.x; ty = R.y;
      if (this.hold) want = this.press && this.up ? 1 : 0; else if (this.up && (R.string || this.auto)) { want = 1; if (R.near >= 1 && !this.auto && !this.wasFull) { this.nt = (this.nt || 0) + dt; if (this.nt < .7) cap = .28; } else this.nt = 0; }
    } else { const p = I.pointer; tx = (p.x - .5) * 2.15; ty = (.5 - p.y) * 2.15; this.up = true; want = this.phone ? (this.hold ? this.press : 1) : this.mouse ? 1 : 0; }
    if (!this.on) want = 0; if (this.cool > 0) want = 0;
    const k = 1 - Math.exp(-dt * (this.cam ? 20 : 30)); this.ax += (cl(tx, -1.15, 1.15) - this.ax) * k; this.ay += (cl(ty, -1.15, 1.15) - this.ay) * k;
    if (want) this.pull = this.pull < cap ? Math.min(cap, this.pull + dt / DRAW) : this.pull; else this.pull = Math.max(0, this.pull - dt / .3);
    this.full = this.pull >= .97; if (this.full && !this.wasFull) { this.wasFull = true; this.onFull?.(this); } if (this.pull < .5) this.wasFull = false; this.held = this.full ? this.held + dt : 0;
    const t = performance.now() / 1000; this.log.push({ t, x: this.ax, y: this.ay }); while (this.log.length > 90) this.log.shift();
  }
  dispose() { if (this.in.read) this.in.read = null; }
}
