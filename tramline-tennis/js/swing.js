// Turns a phone's motion sensors into racket swings.
//
// Phones disagree about axis order (alpha/beta/gamma) and about the sign of gravity,
// so nothing here trusts them: the axis order is worked out by checking which one
// explains how gravity moves across the phone, and turning is measured about "up",
// which is the same however the phone is held. Once a player has taught it their own
// forehand and backhand, swings are compared with those instead.

class Swing {
  constructor(fire) {
    this.fire = fire;
    this.up = null;
    this.err = [0, 0];
    this.sense = 1;           // higher = lighter swings count
    this.hot = false; this.cool = 0; this.last = 0;
    this.trace = [];
    // Apple reports gravity upside down compared with Android. Go by the device itself:
    // other browsers may have Apple's permission prompt too.
    const ua = navigator.userAgent || '';
    this.sign = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? -1 : 1;
    this.taught = null;       // { fore: [..4], back: [..4] }
    this.hitWas = null;
  }

  feed(e, now) {
    const G = e.accelerationIncludingGravity, A = e.acceleration, W = e.rotationRate, s = this.sign;
    if (!G || G.x === null) return false;
    const dt = clamp((now - this.last) / 1000, 0.002, 0.06);
    this.last = now;
    const g = [G.x * s, G.y * s, G.z * s], rad = Math.PI / 180;
    const w = W && W.alpha !== null ? [W.alpha * rad, W.beta * rad, W.gamma * rad] : [0, 0, 0];
    const maps = [[w[1], w[2], w[0]], [w[0], w[1], w[2]]];
    const len = v => Math.hypot(v[0], v[1], v[2]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (!this.up) { const L = len(g) || 1; this.up = g.map(v => v / L); }
    const lin = A && A.x !== null ? [A.x * s, A.y * s, A.z * s] : g.map((v, i) => v - this.up[i] * 9.81);
    const calm = Math.abs(len(g) - 9.81) < 2.2 && len(lin) < 4;
    // Which axis order predicts where gravity went?
    if (calm && len(w) > 0.6 && this.gWas) {
      maps.forEach((m, i) => { const c = cross(m, this.gWas); let q = 0; for (let k = 0; k < 3; k++) q += Math.pow((g[k] - this.gWas[k]) / dt + c[k], 2); this.err[i] = this.err[i] * 0.98 + Math.min(400, q); });
    }
    this.gWas = calm ? g : null;
    // Browsers mostly report x, y, z; believe otherwise only on clear evidence.
    const m = maps[this.err[0] < this.err[1] * 0.6 ? 0 : 1];
    // Carry "up" through the swing with the gyro, and settle it back with gravity when calm.
    const c = cross(m, this.up);
    let u = this.up.map((v, i) => v - c[i] * dt);
    if (calm) { const L = len(g); u = u.map((v, i) => v * 0.9 + g[i] / L * 0.1); }
    const L = len(u) || 1;
    this.up = u.map(v => v / L);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const yaw = dot(m, this.up), rise = dot(lin, this.up), force = Math.max(len(lin) / 13, len(m) / 6) * this.sense;
    this.trace.push({ now, dt, yaw: yaw * dt, rise: rise * dt, w });
    while (this.trace.length && now - this.trace[0].now > 320) this.trace.shift();
    this.force = force;

    // Going back and then forward is two movements, even with no pause between them.
    const turned = this.hitWas && dot(w, this.hitWas) < -0.3 * len(w) * len(this.hitWas);
    if (!this.hot) {
      if (force > 1.2 && (turned || (now > this.cool && this.armed))) { this.hot = true; this.t0 = now; this.peak = force; this.tp = now; this.wp = w; this.armed = false; }
      if (force < 0.95) this.armed = true;
    }
    if (this.hot) {
      if (force > this.peak) { this.peak = force; this.tp = now; this.wp = w; }
      if ((force < this.peak * 0.8 && now - this.t0 > 55) || now - this.t0 > 170) {
        this.hot = false;
        this.cool = now + 230;
        this.hitWas = this.wp;
        // Judge direction only from the moments around the peak, not from the racket going back.
        let turn = 0, lift = 0, all = 0;
        const r = [0, 0, 0];
        for (const q of this.trace) {
          if (q.now > this.tp - 160) lift += q.rise;
          if (q.now < this.tp - 80 || dot(q.w, this.wp) < 0) continue;
          turn += q.yaw;
          all += len(q.w) * q.dt;
          for (let i = 0; i < 3; i++) r[i] += q.w[i] * q.dt;
        }
        const R = len(r) || 1, shape = [r[0] / R, r[1] / R, r[2] / R, all > 0.15 ? clamp(turn / all, -1, 1) : 0];
        this.fire({ at: this.tp, power: clamp((this.peak - 1.1) / 3.3, 0.12, 1), peak: this.peak, shape, lift: clamp(lift, -3, 3) });
      }
    }
    return true;
  }

  // 1 forehand, -1 backhand, 0 too close to call (and then the player gets the benefit).
  side(shape, hand) {
    const T = this.taught;
    if (!T) return Math.abs(shape[3]) < 0.35 ? 0 : Math.sign(shape[3]) * hand;
    let s = 0, n = 0;
    for (let i = 0; i < 4; i++) {
      const d = T.fore[i] - T.back[i];
      s += d * (shape[i] - (T.fore[i] + T.back[i]) / 2);
      n += d * d;
    }
    s /= n / 2;
    return Math.abs(s) < 0.2 ? 0 : Math.sign(s);
  }

  // Learn from a few of each. Returns false if the two sets look alike.
  learn(fores, backs) {
    const mean = L => [0, 1, 2, 3].map(i => L.reduce((s, v) => s + v[i], 0) / L.length);
    const fore = mean(fores), back = mean(backs), was = this.taught;
    if (Math.hypot(...fore.map((v, i) => v - back[i])) < 0.6) return false;
    this.taught = { fore, back };
    if (fores.every(v => this.side(v, 1) > 0) && backs.every(v => this.side(v, 1) < 0)) return true;
    this.taught = was;
    return false;
  }
}
