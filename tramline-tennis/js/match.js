// A match: two players, one ball, the rules, and what each player's feet and racket do.
//
// Side 0 plays from +z (towards the camera), side 1 from -z. Each player's inputs are
// in their own frame, so "right" is always the player's own right. `hand` is 1 or -1:
// the racket side. A ball on the racket side is a forehand, otherwise a backhand, so
// left-handers mirror everything, serve swerve included.

const STEP = 1 / 120;
const IDEAL = 0.12;             // a perfect swing starts this long before contact
const REACH = 0.74, STRETCH = 1.62;

function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r()); }

class Player {
  constructor(side, who, opt) {
    this.side = side;
    this.who = who;
    this.hand = opt.hand || who.hand;
    this.human = !!opt.human;
    this.level = opt.level || LEVELS[2];
    this.manual = !!opt.manual;       // do they run themselves?
    this.sgn = side === 0 ? 1 : -1;   // which end
    this.right = side === 0 ? 1 : -1; // world x of the player's own right
    this.vmax = 5.8 * (1 + who.speed * 0.07) * (this.human ? 1.01 : this.level.run);
    this.acc = 9.5 * (1 + who.speed * 0.08);
    this.stick = { x: 0, y: 0 };
    this.stats = { aces: 0, doubles: 0, winners: 0, errors: 0, first: 0, firstIn: 0, serveWon: 0, served: 0, fastest: 0, points: 0, netPts: 0 };
    this.net = false;
    this.phase = 0;
    this.mood = 0;                    // 1 pleased, -1 not
    this.reset(0, this.sgn * 13);
  }

  reset(x, z) {
    this.x = x; this.z = z; this.vx = this.vz = 0;
    this.goal = { x, z };
    this.plan = null; this.swing = null; this.anim = null; this.hold = 0; this.ready = 0;
  }
}

class Match {
  constructor(opt) {
    this.venue = opt.venue;
    this.rng = opt.rng || Math.random;
    this.on = opt.on || (() => {});
    this.relaxed = opt.relaxed !== false;
    this.realSwing = !!opt.realSwing;
    this.practice = !!opt.practice;
    this.p = [0, 1].map(i => new Player(i, opt.players[i].who, opt.players[i]));
    this.names = this.p.map(p => p.who.short);
    this.score = new Score(opt.format, opt.first === undefined ? (this.rng() < 0.5 ? 0 : 1) : opt.first);
    this.t = 0;
    this.ball = newBall();
    this.live = false;               // is the point still being played?
    this.state = 'wait';
    this.until = 0;
    this.longest = 0;
    this.rally = 0;
    this.marks = [];
    this.drill = { hits: 0, best: 0, n: 0 };
    this.setPoint(1.2);
  }

  other(i) { return this.p[1 - i]; }

  // ---- getting ready -------------------------------------------------------

  setPoint(delay) {
    this.first = true;
    this.lineUp(delay);
  }

  lineUp(delay) {
    const s = this.practice ? 1 : this.score.server, A = this.p[s], B = this.p[1 - s];
    this.server = s;
    this.box = this.practice ? 0 : this.score.court() === 'deuce' ? 1 : -1; // server stands on own right for deuce
    this.state = 'wait';
    this.until = this.t + delay;
    this.live = false;
    this.rally = 0;
    this.toss = null;
    this.tossed = false;
    for (const p of this.p) { p.swing = null; p.plan = null; p.net = false; p.mood = 0; p.hold = 0; p.early = null; }
    if (this.practice) {
      A.goal = { x: 0, z: A.sgn * 12.4 };
      B.goal = { x: 0, z: B.sgn * 12.9 };
    } else {
      A.goal = { x: A.right * this.box * 0.85, z: A.sgn * (COURT.L + 0.28) };
      // Receiver stands where the serve is heading, further back against pace.
      B.goal = { x: B.right * this.box * 3.45, z: B.sgn * (COURT.L + (this.first ? 1.5 : 0.7)) };
    }
    this.ball.n = 9;
    this.holder = s;
  }

  settled(p) { return Math.hypot(p.goal.x - p.x, p.goal.z - p.z) < 0.25 && Math.hypot(p.vx, p.vz) < 0.6; }

  // ---- input ----------------------------------------------------------------

  // A swing from a phone, a key or the computer.
  // at: when it happened on the match clock. power 0..1. kind: index into KINDS.
  // yaw: which way the phone turned (+ is anticlockwise from above), 0 if unknown.
  hit(i, sw) {
    const p = this.p[i];
    if (this.state === 'point' || this.state === 'over') return 'skip';
    if (this.server === i && !this.practice) {
      if (this.state === 'wait') { if (this.t >= this.until - 0.6 && this.settled(p)) { this.startToss(); return 'toss'; } return ''; }
      if (this.state === 'toss') {
        const left = this.toss.tc - this.t;
        if (this.t - this.toss.t0 < 0.62) return '';
        if (left > -0.22) { p.swing = { ...sw }; return 'swing'; }
        return '';
      }
    }
    if (!this.live || !p.plan || this.lastHit === i) { p.air = this.t; return 'air'; }
    const lead = p.plan.t - sw.at;
    if (lead > 0.62) return 'air';
    // A ball on your own right is met by swinging right to left (+), at either end.
    // The racket going back turns the other way, so that is not a swing yet.
    const back = !!sw.yaw && sw.yaw * p.plan.f < 0 && p.plan.y < 2.0;
    if (back && lead > 0.3) return 'back';
    // Several swings before the ball arrives: one from the correct side always counts
    // over one that isn't, and otherwise the best-timed one does.
    sw = { ...sw, back };
    if (p.swing && p.swing.back !== back) { if (back) return ''; }
    else if (p.swing && Math.abs(p.plan.t - IDEAL - p.swing.at) < Math.abs(p.plan.t - IDEAL - sw.at)) return '';
    p.swing = { ...sw };
    return 'swing';
  }

  startToss() {
    const p = this.p[this.server];
    this.state = 'toss';
    this.toss = { t0: this.t, up: this.t + 0.38, tc: this.t + 1.30 };
    p.anim = { kind: 'serve', tc: this.toss.tc, t0: this.t };
    p.swing = null;
    p.vx = p.vz = 0;
    p.x = p.goal.x; p.z = p.goal.z;
    if (!p.human) {
      const e = gauss(this.rng) * 0.03;
      p.swing = { at: this.toss.tc - IDEAL + e, power: 0.8 + this.rng() * 0.2, kind: this.first ? 1 : 0, auto: true };
    }
    this.on('toss', { side: this.server });
  }

  tossPos(t) {
    // Off the fingers at `up`, peaks about 0.6 m above contact, back down to contact at `tc`.
    const p = this.p[this.server], h = 2.62 * p.who.size + 0.16, T = this.toss.tc - this.toss.up, y0 = 1.86 * p.who.size;
    const u = t - this.toss.up, v = (h - y0) / T + GRAV * T / 2;
    const hx = p.right * p.hand;
    return { x: p.x + hx * lerp(-0.12, 0.2, clamp(u / T, 0, 1)), y: y0 + v * u - GRAV * u * u / 2, z: p.z - p.sgn * lerp(0.38, 0.42, clamp(u / T, 0, 1)) };
  }

  // ---- the ball leaves a racket ----------------------------------------------

  launch(i, shot) {
    const b = this.ball;
    Object.assign(b, solve(b, shot.x, shot.z, shot.speed, shot.clear, shot.top, shot.side || 0, shot.dip || 0));
    b.n = 0;
    b.cord = false;
    this.lastHit = i;
    this.lastShot = shot;
    this.lastHitT = this.t;
    this.seen = foresee(b, this.venue, this.t);
    const kmh = Math.hypot(b.vx, b.vy, b.vz) * 3.6;
    shot.kmh = kmh;
    const q = this.other(i), p = this.p[i];
    q.plan = null;
    q.swing = null;
    p.plan = null;
    q.lookAt = 0;
    q.readAt = this.t + (q.human ? 0.12 : q.level.react * (shot.serve ? 0.8 : 1)) ;
    p.recoverAt = this.t + 0.22;
    return kmh;
  }

  serve() {
    const p = this.p[this.server], sw = p.swing, L = p.level, second = !this.first, r = this.rng;
    const pos = this.tossPos(this.t);
    Object.assign(this.ball, pos);
    // e > 0 is an early swing (above the ideal height), e < 0 late (the toss has dropped).
    let e = clamp((this.toss.tc - IDEAL - sw.at) / 0.17, -1.3, 1.3);
    if (Math.abs(e) < 0.18) e *= 0.4;
    const f = p.hand, clean = 1 - Math.min(1, Math.abs(e));
    let a, pw = sw.power, sd;
    if (p.human) {
      a = clamp(-f * e * 0.75 + p.stick.x * 0.95 + gauss(r) * 0.06, -1.25, 1.25);
      sd = (this.relaxed ? 0.10 : 0.2) + (1 - clean) * (this.relaxed ? 0.28 : 0.5);
    } else {
      a = r() < 0.75 ? (r() < 0.5 ? -0.92 : 0.92) : (r() - 0.5);
      if (second) a *= 0.55;
      a += gauss(r) * 0.1 * L.err;
      sd = (second ? 0.17 : 0.40) * lerp(1, L.err, 0.35);
      pw *= second ? 0.75 : 1;
    }
    const tx = p.right * (-this.box * 2.02 + a * 1.72), kind = sw.kind;
    let speed = lerp(39, 56, pw) * (1 + p.who.power * 0.06) * (0.9 + 0.1 * clean), top = 70, side = 50, clear = 0.07, deep = 5.85;
    if (!p.human) speed *= lerp(0.72, 1, L.first);
    if (kind === 2) { speed *= 0.86; top = 110; side = 330; clear = 0.10; }           // sliced
    if (kind === 0 || (second && p.human && kind !== 1)) { speed *= 0.80; top = 300 + p.who.spin * 40; side = 110; clear = 0.32; deep = 5.6; }
    if (second && !p.human) { speed *= 0.93; }
    if (this.relaxed && p.human && second) { sd *= 0.6; deep = 5.5; }
    let miss = gauss(r) * sd - e * (this.relaxed ? 0.10 : 0.3);
    // Late contact drags it down into the net; early sends it long.
    const z = -p.sgn * (deep + miss * 1.7);
    const dip = miss < -0.42 || e < -0.85 ? 0.05 + r() * 0.3 : 0;
    const kmh = this.launch(this.server, { x: tx, z, speed, clear, top, side: side * p.hand, dip, serve: true, e, q: clean, kind: 'serve' });
    p.anim = { kind: 'serve', tc: this.t, t0: this.toss.t0, cx: this.ball.x, cy: this.ball.y, cz: this.ball.z };
    p.stats.served++;
    if (this.first) p.stats.first++;
    p.stats.fastest = Math.max(p.stats.fastest, kmh);
    this.state = 'rally';
    this.live = true;
    this.isServe = true;
    this.rally = 1;
    this.on('hit', { side: this.server, serve: true, kmh, e: p.human ? e : 0, power: pw, kind: 'serve', q: clean, pos });
  }

  // The stroke itself. Timing sets direction, swing speed sets pace, reach sets quality.
  strike(i) {
    const p = this.p[i], q = this.other(i), b = this.ball, r = this.rng, sw = p.swing, L = p.level;
    const lat = (b.x - p.x) * p.right, away = (b.z - p.z) * p.sgn, off = Math.abs(lat);
    const f = p.plan.f, fore = f === p.hand, volley = b.n === 0, over = b.y > 2.0;
    if (off > STRETCH || Math.abs(away) > 1.6 || b.y > 3.05 || (this.realSwing && sw.back)) { this.on('whiff', { side: i }); p.plan.missed = true; return false; }
    const stretch = clamp((off - 1.05) / 0.6, 0, 1) + clamp((Math.abs(away + 0.35) - 0.6) / 0.8, 0, 0.6) + (b.y < 0.35 && !volley ? 0.25 : 0);
    const inV = Math.hypot(b.vx, b.vz);
    let e = clamp((p.plan.t - IDEAL - sw.at) / (this.relaxed ? 0.30 : 0.21), -1.25, 1.25);
    const raw = e;
    if (Math.abs(e) < 0.16) e *= 0.35;
    let quality = 1 - 0.42 * Math.max(0, Math.abs(e) - 0.15) - 0.34 * Math.min(1, stretch) - clamp((inV - 14) / 34, 0, 0.3) + p.who.control * 0.05 - (fore ? 0 : 0.03);
    // Hitting on the run costs control, unless you are moving into the shot.
    quality -= 0.30 * Math.pow(Math.min(1, Math.abs(p.vx) / 5.5), 1.5) * (p.human && this.relaxed ? 0.6 : 1);
    quality = clamp(quality, 0.08, 1);
    // Long rallies wear everyone down a little.
    const tired = 1 + clamp((this.rally - 3) * 0.09, 0, 1.8);
    let kind = KINDS[sw.kind] || 'topspin', pw = clamp(sw.power, 0, 1), aim, depth, sdx, sdz, netErr = 0;
    if (p.human) {
      // Early pulls the ball across the body, late pushes it the other way; mirrored for left-handers.
      aim = -f * (0.16 + e * (this.relaxed ? 0.82 : 1.0)) + p.stick.x * 0.85;
      const lim = this.relaxed ? 1.0 + (1 - quality) * 0.12 : 1.3;
      aim = clamp(aim, -lim, lim);
      const k = this.relaxed ? 0.85 : 1.1;
      sdx = (0.14 + (1 - quality) * 1.1) * k * tired;
      sdz = (0.22 + (1 - quality) * 1.7 + (pw > 0.92 ? 0.25 : 0)) * k * tired;
      if (r() < (0.012 + Math.pow(1 - quality, 2) * 0.8) * k * tired) netErr = 0.12 + r() * 0.35;
    } else {
      aim = sw.aim;
      sdx = (0.40 + (1 - quality) * 1.4) * L.err * tired * (sw.risk ? 1.25 : 1);
      sdz = (0.66 + (1 - quality) * 2.2) * L.err * tired;
      if (r() < (0.034 + Math.pow(1 - quality, 2) * 0.9) * L.err * tired * (sw.risk ? 1.7 : 1)) netErr = 0.08 + r() * 0.3;
    }
    const near = Math.abs(b.z), pow = 1 + p.who.power * 0.06;
    let speed, top, side = 0, clear;
    if (over && kind !== 'lob' && kind !== 'drop') {
      kind = 'smash'; speed = lerp(36, 54, pw) * pow; top = 60; clear = 0.12; depth = lerp(8.2, 9.8, r());
    } else if (volley && kind !== 'lob' && kind !== 'drop') {
      speed = lerp(19, 32, pw) * pow; top = -50; clear = 0.16; depth = lerp(7.6, 9.8, pw * 0.7 + 0.3 * r()); kind = 'volley';
    } else if (kind === 'flat') {
      speed = lerp(26, 41, pw) * pow; top = 80; clear = 0.24; depth = 10.35;
    } else if (kind === 'slice') {
      speed = lerp(17, 25, pw); top = -190; side = p.hand * (fore ? 1 : -1) * 60; clear = 0.24; depth = 9.9;
    } else if (kind === 'lob') {
      speed = lerp(17.5, 19, pw); top = 110; clear = q.net || Math.abs(q.z) < 7 ? 3.3 : 2.6; depth = 10.4; sdz *= 0.8;
    } else if (kind === 'drop') {
      speed = 14; top = -150; clear = 0.28; depth = lerp(1.7, 2.7, pw); sdz *= 0.45;
    } else {
      speed = lerp(22, 36, pw) * pow; top = (210 + 110 * Math.max(pw, 0.4)) * (1 + p.who.spin * 0.14) * (sw.lift ? clamp(0.75 + sw.lift * 0.25, 0.7, 1.25) : 1);
      clear = lerp(0.85, 0.42, pw); depth = lerp(8.4, 10.3, 0.3 + pw * 0.7);
    }
    if (!p.human) speed *= L.pace;
    speed *= lerp(0.72, 1, quality);
    // From close in there is less court to hit into.
    if (near < 5 && kind !== 'smash') speed = Math.min(speed, 21 + near * 2.4);
    const X = p.right * aim * 3.45 + gauss(r) * sdx;
    let Z = depth + gauss(r) * sdz + (quality < 0.4 ? (r() - 0.6) * 1.6 : 0);
    clear *= lerp(1.15, 1, quality);
    const pos = { x: b.x, y: b.y, z: b.z };
    const kmh = this.launch(i, { x: X, z: -p.sgn * Math.max(1.2, Z), speed, clear, top, side, e, q: quality, kind, fore, stretch, dip: netErr });
    p.anim = { kind: over ? 'smash' : volley ? 'volley' : kind === 'slice' || kind === 'drop' ? 'slice' : 'drive', fore, tc: this.t, cx: pos.x, cy: pos.y, cz: pos.z, off };
    this.rally++;
    this.isServe = false;
    if (volley || near < 6) p.net = true;
    if (p.human && !p.manual) { if (p.stick.y > 0.55) p.net = true; if (p.stick.y < -0.55) p.net = false; }
    if (!p.human) p.net = p.net || !!sw.approach;
    if (volley && !p.wasNet) { p.wasNet = true; p.stats.netPts++; }
    this.on('hit', { side: i, serve: false, kmh, e: raw, power: pw, kind, q: quality, pos, fore, volley });
    return true;
  }

  // ---- footwork ----------------------------------------------------------------

  // Choose where to meet the ball: forehand or backhand, on the rise or later, volley or not.
  choose(p) {
    const S = this.seen, serve = this.isServe;
    let best = null;
    for (let i = 0; i < S.path.length; i += 2) {
      const s = S.path[i];
      if (s.t < this.t + 0.02 || s.z * p.sgn < 0.35 || s.n > 1) continue;
      if (s.n === 0 && (serve || Math.abs(s.z) > 9.5)) continue;
      if (s.y < 0.18 || s.y > 2.75) continue;
      const smash = s.y > 2.05;
      if (smash && s.n === 1 && Math.abs(s.z) > 10) continue;
      for (const f of [p.hand, -p.hand]) {
        const fore = f === p.hand;
        if (smash && !fore) continue;
        const r = smash ? 0.22 : REACH, gx = s.x - p.right * f * r, gz = s.z + p.sgn * (smash ? 0.3 : 0.38);
        const d = Math.hypot(gx - p.x, gz - p.z), need = d / p.vmax + Math.min(1, d) * p.vmax / (2 * p.acc) * 0.9, slack = s.t - this.t - need;
        let c = Math.max(0, -slack) * 14 + Math.abs(s.y - 1.02) * (s.y > 1.02 ? 1.1 : 1.0) + d * 0.30 + (s.t - this.t) * 0.35;
        if (!fore) c += 0.12;
        if (s.n === 0 && !smash) c += p.net ? 0.1 : 2.2;
        if (smash) c -= 1.4;
        if (Math.abs(gz) > 16.8) c += 2;
        // Running round the ball past the sideline isn't worth it.
        if (Math.abs(gx) > 6.8) c += (Math.abs(gx) - 6.8) * 2;
        if (!best || c < best.c) best = { c, t: s.t, f, gx, gz, y: s.y, x: s.x, z: s.z, n: s.n, late: Math.max(0, -slack) };
      }
    }
    return best;
  }

  // With manual running, the contact point is wherever the ball passes the player.
  cross(p) {
    const S = this.seen;
    for (let i = 1; i < S.path.length; i++) {
      const s = S.path[i];
      if (s.t < this.t - 0.04 || s.n > 1 || s.z * p.sgn < 0.35) continue;
      if (this.isServe && s.n === 0) continue;
      if ((s.z - (p.z - p.sgn * 0.38)) * p.sgn >= 0 && s.y < 2.8) {
        const f = (s.x - p.x) * p.right >= 0 ? 1 : -1;
        return { t: s.t, f, gx: p.x, gz: p.z, x: s.x, y: s.y, z: s.z, n: s.n, late: 0 };
      }
    }
    return null;
  }

  think(p) {
    if (p.human || !p.plan || p.swing) return;
    // The computer picks its shot shortly before contact, looking at where the opponent is.
    if (p.plan.t - this.t > 0.3) return;
    const L = p.level, q = this.other(p.side), r = this.rng, qx = q.x * p.right, deep = Math.abs(p.plan.z) > 10.5, hurt = p.plan.late > 0.08;
    const smart = r() < L.wit;
    let aim = (r() - 0.5) * 1.3, kind = 0, power = 0.5 + r() * 0.4 + L.wit * 0.1, risk = false, approach = false;
    if (smart) {
      aim = -Math.sign(qx + q.vx * p.right * 0.25 || 1) * lerp(0.5, 0.97, r());
      // Wrong-foot someone who is already running.
      if (Math.abs(q.vx) > 4 && r() < 0.25) aim = -aim * 0.8;
      if (!deep && !hurt && Math.abs(p.plan.z) < 9) { power = 0.85; kind = r() < 0.5 ? 1 : 0; risk = true; approach = r() < 0.75; }
    }
    if (Math.abs(q.z) < 6.5) { if (hurt || r() < 0.35) kind = 3; else { power = 0.9; aim = Math.sign(aim || 1) * 0.92; } }
    else if (hurt) { kind = r() < 0.55 ? 2 : r() < 0.3 ? 3 : 0; power = 0.4; aim *= 0.5; }
    else if (r() < 0.10) { kind = 2; power = 0.5; }
    else if (!deep && Math.abs(q.z) > 12.5 && r() < 0.13 * L.wit + 0.03) { kind = 4; aim = Math.sign(aim) * 0.7; }
    if (this.practice) { aim = clamp((this.drillAim || 0), -0.9, 0.9); this.drillAim = (r() - 0.5) * 1.5; kind = 0; power = 0.35; risk = false; approach = false; }
    p.swing = { at: p.plan.t - IDEAL + gauss(r) * 0.03 * L.err, power, kind, aim, risk, approach, auto: true };
  }

  home(p) {
    // Where to wait: behind the middle of the angles the opponent can hit.
    const q = this.other(p.side), away = this.lastHit === p.side;
    const bx = away && this.lastShot ? this.lastShot.x : q.x;
    if (p.net) return { x: clamp(bx * 0.32, -1.7, 1.7), z: p.sgn * 3.1 };
    return { x: clamp(-bx * 0.20, -1.3, 1.3), z: p.sgn * (COURT.L + 0.95) };
  }

  walk(p, dt) {
    let gx = p.goal.x, gz = p.goal.z, cap = p.vmax;
    if (this.state === 'wait') cap = 3.6;
    if (this.state === 'point' || this.state === 'over') cap = 2.2;
    if (this.state === 'toss' && p.side === this.server) { p.vx = p.vz = 0; return; }
    if (this.live) {
      if (p.manual && p.human) {
        const m = Math.hypot(p.stick.x, p.stick.y);
        const L = p.plan, busy = p.anim && this.t - p.anim.tc < 0.25 && this.t > p.anim.tc - 0.12;
        if (m > 0.15 && !busy) { gx = p.x + p.stick.x * p.right * 2; gz = p.z - p.stick.y * p.sgn * 2; cap *= Math.min(1, m); }
        else {
          gx = p.x; gz = p.z;
          // A small nudge onto the ball, so you needn't be inch-perfect.
          if (L && L.t - this.t < 0.7) { const want = L.x - p.right * L.f * REACH; if (Math.abs(want - p.x) < 0.9) gx = want; }
        }
        gx = clamp(gx, -8, 8);
        gz = p.sgn * clamp(gz * p.sgn, 1.2, 16.8);
      } else if (this.t < (p.recoverAt || 0)) { gx = p.x + p.vx * 0.1; gz = p.z + p.vz * 0.1; }
      else if (p.plan && !p.plan.missed) { gx = p.plan.gx; gz = p.plan.gz; }
      else { const h = this.home(p); gx = h.x; gz = h.z; cap *= 0.86; }
    }
    const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz), v = Math.min(cap, Math.sqrt(2 * p.acc * 0.8 * d));
    const wx = d > 0.02 ? dx / d * v : 0, wz = d > 0.02 ? dz / d * v : 0;
    let ax = wx - p.vx, az = wz - p.vz;
    const a = Math.hypot(ax, az), lim = p.acc * dt * (d < 0.6 ? 1.6 : 1);
    if (a > lim) { ax *= lim / a; az *= lim / a; }
    const before = Math.hypot(p.vx, p.vz);
    p.vx += ax; p.vz += az;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.z * p.sgn < 0.7) p.z = p.sgn * 0.7;
    const sp = Math.hypot(p.vx, p.vz);
    p.phase += sp * dt * (sp > 3 ? 2.35 : 3.1);
    if (this.live && before > 4 && a > lim * 3 && this.t - (p.skid || 0) > 0.45) { p.skid = this.t; this.on('step', { side: p.side, x: p.x }); }
  }

  // ---- the clock -----------------------------------------------------------------

  step() {
    const dt = STEP, b = this.ball;
    this.t += dt;
    for (const p of this.p) this.walk(p, dt);

    if (this.state === 'wait') {
      const s = this.p[this.server];
      if (this.t > this.until && this.settled(s) && this.settled(this.p[1 - this.server])) {
        if (this.practice) this.feed();
        else if (!s.human) this.startToss();
      }
    } else if (this.state === 'toss') {
      const p = this.p[this.server], T = this.toss;
      if (this.t >= T.up) Object.assign(b, this.tossPos(this.t), { vx: 0, vy: 0, vz: 0 });
      if (p.swing && this.t >= T.tc - 0.02 && this.t >= p.swing.at + 0.05) this.serve();
      else if (this.t > T.tc + 0.24) {
        // Let it drop and catch it. No penalty, as in the rules.
        this.state = 'wait'; this.until = this.t + 0.7; p.anim = null; p.swing = null; this.on('catch', { side: this.server });
      }
    } else {
      const ev = this.flyBall(dt);
      if (ev) this.judge(ev);
    }

    if (this.live) for (const p of this.p) {
      if (this.lastHit === p.side) { p.plan = null; continue; }
      if (this.t < p.readAt) continue;
      if (p.manual && p.human) { if (!p.plan || !p.plan.missed) { const miss = p.plan && p.plan.missed; p.plan = this.cross(p); if (p.plan) p.plan.missed = miss; } }
      else if (!p.plan && this.t >= (p.lookAt || 0)) { p.plan = this.choose(p); p.lookAt = this.t + 0.08; }
      const L = p.plan;
      if (!L || L.missed) continue;
      this.think(p);
      if (!p.anim || p.anim.tc !== L.t) p.anim = { kind: L.y > 2.0 ? 'smash' : L.n === 0 ? 'volley' : 'drive', fore: L.f === p.hand, tc: L.t, cx: L.x, cy: L.y, cz: L.z, wait: true };
      // Swung the other way? Hold on briefly, in case that was the racket going back.
      const doubt = this.realSwing && p.swing && p.swing.back;
      p.anim.wait = !p.swing || doubt;
      if (p.swing && (p.swing.kind === 2 || p.swing.kind === 4) && p.anim.kind === 'drive') p.anim.kind = 'slice';
      if (p.swing && this.t >= L.t + (doubt ? 0.15 : 0) && this.t >= p.swing.at + 0.02) this.strike(p.side);
      else if (this.t > L.t + 0.13 && !p.swing) { L.missed = true; p.anim = null; }
    }

    if (this.state === 'point' && this.t > this.until && !this.hang) this.after();
  }

  flyBall(dt) {
    const b = this.ball;
    if (b.n > 12) return '';
    let ev = '';
    for (let k = 0; k < 2; k++) {
      const e = fly(b, dt / 2, this.venue);
      if (e) { ev = e; if (e === 'bounce') this.landed = { x: b.x, z: b.z }; this.on(e, { x: b.x, z: b.z, v: Math.hypot(b.vx, b.vz), n: b.n }); }
    }
    // Back wall and side boards.
    if (Math.abs(b.z) > 18.1 && b.z * b.vz > 0) { b.vz *= -0.32; b.vx *= 0.5; this.on('wall', { x: b.x, z: b.z }); }
    if (Math.abs(b.x) > 9.0 && b.x * b.vx > 0) { b.vx *= -0.32; b.vz *= 0.5; this.on('wall', { x: b.x, z: b.z }); }
    if (b.n > 1 && !this.live) { b.vx *= 0.996; b.vz *= 0.996; }
    b.rot += Math.hypot(b.wx, b.wy, b.wz) * dt;
    return ev;
  }

  // ---- rulings --------------------------------------------------------------------

  judge(ev) {
    if (!this.live || ev !== 'bounce') return;
    const b = this.ball, h = this.lastHit, p = this.p[h], far = b.z * p.sgn < 0, c = 0.028;   // a ball touching any of the line is in
    if (b.n >= 2) { this.finish(h, this.isServe ? 'ace' : 'winner'); return; }
    const ax = Math.abs(b.x) - c, az = Math.abs(b.z) - c;
    if (this.isServe) {
      const sx = b.x * p.right * -this.box;       // positive when in the correct half
      const inBox = far && az <= COURT.SL && ax <= COURT.W && sx > -c;
      const gap = far ? Math.max(az - COURT.SL, ax - COURT.W, -sx - c) : 9;
      if (!inBox) { this.fault(gap); return; }
      if (b.cord) { this.live = false; this.state = 'point'; this.until = this.t + 1.7; this.next = 'let'; this.on('call', { text: 'Let', say: 'Let' }); return; }
      if (this.first) p.stats.firstIn++;
      this.mark(gap);
      return;
    }
    const gap = far ? Math.max(ax - COURT.W, az - COURT.L) : 9;
    if (gap > 0) { this.mark(gap); this.finish(1 - h, b.cord || !far ? 'net' : 'out', gap); return; }
    this.mark(gap);
  }

  mark(gap) { this.last = { x: this.ball.x, z: this.ball.z, gap, vx: this.ball.vx, vz: this.ball.vz }; }

  fault(gap) {
    const p = this.p[this.server], net = gap > 5 || this.ball.cord;
    this.live = false;
    this.mark(gap);
    if (this.first) {
      this.state = 'point'; this.until = this.t + 1.5; this.next = 'second';
      this.on('call', { text: net ? 'Net. Second serve' : 'Fault', say: 'Fault', close: !net && gap < 0.09, mark: this.last });
    } else {
      p.stats.doubles++;
      this.finish(1 - this.server, 'double', gap);
    }
  }

  finish(w, how, gap) {
    const W = this.p[w], l = this.p[1 - w], P = this.practice;
    this.live = false;
    this.state = 'point';
    if (P) { this.drill.best = Math.max(this.drill.best, this.drill.hits); this.drill.hits = 0; this.until = this.t + 1.4; this.next = 'point'; this.on('call', { text: how === 'winner' ? (w === 0 ? 'Winner' : 'Missed') : how === 'net' ? 'Net' : 'Out', say: '', w, how }); return; }
    if (how === 'ace') W.stats.aces++;
    else if (how === 'winner') W.stats.winners++;
    else if (how !== 'double') l.stats.errors++;
    if (w === this.server) W.stats.serveWon++;
    W.stats.points++;
    this.longest = Math.max(this.longest, this.rally);
    for (const p of this.p) p.wasNet = false;
    const res = this.score.point(w);
    this.result = res;
    const big = res.type === 'match' ? 3 : res.type === 'set' ? 2 : res.type === 'game' ? 1 : 0;
    this.until = this.t + 2.7 + big * 0.7;
    this.next = 'point';
    const show = big > 0 || how === 'ace' || how === 'winner';
    W.mood = show ? 1 : 0; l.mood = show || how === 'double' ? -1 : 0; W.mt = l.mt = this.t;
    for (const p of this.p) { p.goal = { x: p.x * 0.7, z: p.sgn * Math.max(Math.abs(p.z), 9) }; p.plan = null; }
    this.on('call', {
      text: { ace: 'Ace', winner: 'Winner', out: 'Out', net: 'Net', double: 'Double fault' }[how],
      say: { ace: '', winner: '', out: 'Out', net: '', double: 'Double fault' }[how],
      w, how, res, close: gap !== undefined ? how !== 'net' && gap < 0.09 : how === 'winner' && this.last && this.last.gap > -0.05, mark: this.last, rally: this.rally, kmh: this.lastShot.kmh
    });
  }

  after() {
    if (this.next === 'let') { this.lineUp(0.8); return; }
    if (this.next === 'second') { this.first = false; this.lineUp(0.8); return; }
    if (this.score.winner >= 0) { if (this.state !== 'over') { this.state = 'over'; this.on('over', { w: this.score.winner }); } return; }
    if (this.result && this.result.ends) this.on('ends', { flipped: this.score.flipped });
    this.setPoint(this.result && this.result.type !== 'point' ? 1.6 : 1.0);
    this.on('next', {});
  }

  // Practice: a friendly feeder starts each rally from the far end.
  feed() {
    const A = this.p[1], b = this.ball;
    Object.assign(b, newBall(), { x: A.x + 0.6 * A.right, y: 1, z: A.z - A.sgn * 0.4 });
    this.state = 'rally'; this.live = true; this.isServe = false; this.rally = 1;
    const kmh = this.launch(1, { x: (this.rng() - 0.5) * 4.6, z: 9.3, speed: 23, clear: 0.9, top: 170, kind: 'topspin', e: 0, q: 1 });
    A.anim = { kind: 'drive', fore: true, tc: this.t, cx: b.x, cy: b.y, cz: b.z };
    this.on('hit', { side: 1, kmh, e: 0, power: 0.4, kind: 'topspin', q: 1, pos: { x: b.x, y: b.y, z: b.z } });
  }
}
