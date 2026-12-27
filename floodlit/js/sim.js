// The match: ball, players, rules and the people who aren't you. No drawing here.
// x runs goal to goal, z across the pitch (towards the camera), y up. Metres and seconds.

const GRAV = 9.8, BALL_R = 0.11;

class Match {
  constructor(opt) {
    this.size = opt.size || 7;
    this.f = PITCH[this.size];
    this.venue = opt.venue || VENUES[0];
    this.cage = !!this.venue.cage;
    this.rng = opt.rng || Math.random;
    this.on = opt.on || (() => {});
    this.half = opt.half || 120;
    this.offside = !!opt.offside && !this.cage;
    this.knockout = !!opt.knockout;       // must have a winner
    this.level = SKILLS[opt.level || 'steady'];
    this.t = 0;
    this.period = 1;
    this.score = [0, 0];
    this.stats = [0, 1].map(() => ({ shots: 0, target: 0, passes: 0, done: 0, ball: 0, tackles: 0, corners: 0, fouls: 0, saves: 0 }));
    this.goals = [];
    this.dir = [1, -1];                   // which way each side attacks
    this.humans = (opt.humans || []).map((h, i) => ({ i, team: h.team, p: null, in: { x: 0, z: 0, pass: 0, shoot: 0, thru: 0, lob: 0, run: 0, fin: 0, call: 0, guard: 0 }, ev: [], hold: null, queue: null, swipe: null }));
    this.sides = opt.clubs.map((club, team) => {
      const shape = (SHAPES[this.size][(opt.shapes || [])[team]] || Object.values(SHAPES[this.size])[0]), people = squad(club, this.size);
      const human = this.humans.some(h => h.team === team);
      const mk = (q, i, [hx, hz, role]) => ({
        ...q, id: team * 20 + i, team, role, hx, hz, x: 0, z: 0, vx: 0, vz: 0, y: 0, face: 0, act: null, actT: 0, cool: 0, human: -1,
        max: 7.5 * q.pace * (human ? 0.985 : this.level.pace) * (0.92 + 0.1 * (role === 'F' ? club.att : role === 'D' ? club.def : club.mid) / 80),
        pass: q.touch * club.mid / 80, shot: q.touch * club.att / 80 * (role === 'F' ? 1.06 : role === 'D' ? 0.88 : 0.97), steal: club.def / 80 * (role === 'D' ? 1.12 : role === 'F' ? 0.8 : 1),
        keep: club.def / 80 * (human ? 0.93 : this.level.keep), think: this.rng() * 0.3, run: 0, runT: 1 + this.rng() * 3, tx: 0, tz: 0, fast: false, stride: this.rng() * 6
      });
      return { club, team, human, ps: [mk(people[0], 0, [-0.97, 0, 'GK']), ...shape.map((s, i) => mk(people[i + 1], i + 1, s))], press: 0 };
    });
    this.all = [...this.sides[0].ps, ...this.sides[1].ps];
    this.ball = { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0, curl: 0, roll: 0 };
    this.owner = null;
    this.held = false;                    // in the keeper's hands
    this.last = null;                     // last to touch it
    this.to = null;                       // who a pass is meant for
    this.path = [];
    this.tick = 0;
    if (opt.pensOnly) { this.pens = { score: [[], []], first: 0 }; this.period = 5; this.lineUp(0); this.nextPen(); }
    else this.kickOff(0);
  }

  // ---- helpers ------------------------------------------------------------

  goalX(team) { return this.dir[team] * this.f.L / 2; }                // the goal this team attacks
  near(list, x, z, skip) { let b = null, d = 1e9; for (const p of list) { if (p === skip) continue; const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; b = p; } } return [b, d]; }
  mates(p) { return this.sides[p.team].ps; }
  foes(p) { return this.sides[1 - p.team].ps; }
  human(p) { return p && p.human >= 0 ? this.humans[p.human] : null; }
  give(h, p) { if (!p || h.p === p) return; if (p.human >= 0) return; if (h.p) h.p.human = -1; h.p = p; p.human = h.i; h.hold = null; }

  lineUp(team) {
    for (const s of this.sides) for (const p of s.ps) {
      const d = this.dir[s.team], L = this.f.L / 2, own = Math.min(p.hx * 0.75 - 0.12, -0.035);
      p.x = d * L * (p.role === 'GK' ? -0.96 : own);
      p.z = p.hz * this.f.W / 2 * 0.8;
      p.vx = p.vz = p.y = 0;
      p.act = null;
      p.run = 0;
      p.face = Math.atan2(d, 0);
    }
    this.humans.forEach(h => { h.idle = 0; });
    this.humans.forEach(h => { const ps = this.sides[h.team].ps.filter(p => p.role !== 'GK' && (p.human < 0 || p.human === h.i)); this.give(h, this.near(ps, 0, 0)[0]); });
  }

  kickOff(team) {
    this.lineUp(team);
    const fw = this.sides[team].ps.reduce((a, b) => b.hx > a.hx ? b : a);
    this.setPiece('kickoff', team, 0, 0, fw);
  }

  // Ball is dead: short pause while everyone walks into place.
  dead(kind, team, x, z) {
    this.phase = 'dead';
    this.shotAt = null;
    this.wait = kind === 'foul' || kind === 'offside' ? 1.5 : 1.1;
    this.next = { kind, team, x, z };
    this.owner = null;
    this.held = false;
    this.to = null;
    this.on('dead', null, { kind, team });
  }

  setPiece(kind, team, x, z, who) {
    const b = this.ball, d = this.dir[team], ps = this.sides[team].ps;
    let p = who || (kind === 'goalkick' ? ps[0] : this.near(ps.slice(1), x, z)[0]);
    if (kind === 'corner' && !who) p = ps.filter(q => q.role !== 'GK').sort((a, c) => Math.abs(a.z - z) - Math.abs(c.z - z))[0];
    this.inNet = 0;
    Object.assign(b, { x, z, y: BALL_R, vx: 0, vy: 0, vz: 0, bend: 0, check: 0 });
    const face = kind === 'corner' ? Math.atan2(-Math.sign(x) * 0.35, -Math.sign(z)) : kind === 'throw' ? Math.atan2(d * 0.5, -Math.sign(z)) : Math.atan2(d, 0);
    p.x = x - Math.sin(face) * 0.6;
    p.z = z - Math.cos(face) * 0.6;
    p.vx = p.vz = p.y = 0;
    p.face = face;
    p.act = null;
    this.phase = 'set';
    this.set = { kind, p, t: 0, face };
    this.owner = p;
    this.held = false;
    this.last = p;
    this.flag = null;
    const h = this.humans.find(q => q.team === team && q.p === p) || this.humans.filter(q => q.team === team).sort((a, c) => (a.setAt || 0) - (c.setAt || 0))[0];
    if (h) { this.give(h, p); h.setAt = this.t; h.hold = null; }
    this.on('set', p, kind);
  }

  // ---- every step ---------------------------------------------------------

  step(dt) {
    if (this.phase === 'full') return;
    if (this.phase === 'pen') { this.penStep(dt); this.moveAll(dt); return; }
    if (this.phase === 'goal' || this.phase === 'break') {
      this.wait -= dt;
      this.ballStep(dt, true);
      this.celebrate(dt);
      this.moveAll(dt);
      if (this.wait <= 0) this.resume();
      return;
    }
    this.t += dt;
    this.tick -= dt;
    if (this.phase === 'dead') {
      this.wait -= dt;
      this.ballStep(dt, true);
      if (this.wait <= 0) { const n = this.next; if (n.kind === 'pen') this.startPen(n.team, true); else this.setPiece(n.kind, n.team, n.x, n.z); }
    }
    if (this.tick <= 0) { this.tick = 0.1; this.look(); }
    if (this.phase === 'set') {
      const s = this.set, h = this.human(s.p);
      s.t += dt;
      if (!h && s.t > (s.kind === 'kickoff' ? 0.9 : 1.5)) this.takeSet(s.p);
      else if (h && s.t > 7) this.takeSet(s.p);
    }
    for (const h of this.humans) this.play(h, dt);
    for (const p of this.all) this.plan(p, dt);
    this.moveAll(dt);
    if (this.phase === 'play') {
      this.challenge(dt);
      this.ballStep(dt);
      this.touch(dt);
      if (this.owner) this.stats[this.owner.team].ball += dt;
      if (this.t >= this.half && !this.danger()) this.whistle();
    } else if (this.phase === 'set') this.carry(dt);
  }

  // Don't blow up in the middle of an attack.
  danger() { return this.t < this.half + 6 && (this.owner ? Math.abs(this.ball.x - this.goalX(this.owner.team)) < this.f.boxD * 1.5 : this.ball.y > 0.5); }

  whistle() {
    this.owner = null;
    if (this.period === 1) { this.phase = 'break'; this.wait = 4.5; this.on('half'); return; }
    if (this.knockout && this.score[0] === this.score[1]) { this.pens = { score: [[], []], first: this.rng() < 0.5 ? 0 : 1 }; this.period = 5; this.phase = 'break'; this.wait = 4; this.on('topens'); return; }
    this.phase = 'full';
    this.on('full');
  }

  resume() {
    if (this.period === 5) { this.lineUp(0); this.nextPen(); return; }
    if (this.phase === 'break') { this.period = 2; this.t = 0; this.dir = [-1, 1]; this.kickOff(1); return; }
    if (this.t >= this.half) { this.whistle(); if (this.phase !== 'goal') return; }
    this.kickOff(this.conceded);
  }

  // Ten times a second: where is the ball going, and who should care?
  look() {
    const b = { ...this.ball };
    this.path.length = 0;
    if (!this.owner) for (let i = 0; i < 36; i++) { this.path.push([b.x, b.y, b.z]); this.fly(b, 0.1); }
    for (const s of this.sides) {
      const out = s.ps.slice(1);
      s.chase = null;
      s.second = null;
      if (this.owner) {
        const o = this.owner, by = out.map(p => [Math.hypot(p.x - o.x - o.vx * 0.3, p.z - o.z - o.vz * 0.3) + (this.behind(p, o) ? 0 : 2.5), p]).sort((a, c) => a[0] - c[0]);
        if (o.team !== s.team) { s.chase = by[0][1]; s.second = by[1] && by[1][1]; }
      } else {
        const by = s.ps.map(p => { const [t, i] = this.meet(p); p.meetAt = i; return [t, p]; }).sort((a, c) => a[0] - c[0]);
        s.chase = this.to && this.to.team === s.team && by.find(q => q[1] === this.to)[0] < by[0][0] + 1 ? this.to : by[0][1];
        s.eta = by[0][0];
      }
      // Last defender's line, for offside
      const d = this.dir[1 - s.team], xs = s.ps.map(p => p.x * d).sort((a, c) => c - a);
      s.line = Math.max(xs[1], this.ball.x * d, 0);
    }
  }

  behind(p, o) { const d = this.dir[o.team]; return p.x * d > o.x * d - 0.5; }

  // Earliest time a player can reach the ball's path.
  meet(p) {
    const n = this.path.length, tall = p.role === 'GK' && this.inBox(p.team, this.ball.x, this.ball.z) ? 2.3 : 1.2;
    for (let i = 0; i < n; i++) {
      const q = this.path[i];
      if (q[1] > tall) continue;
      if (Math.hypot(q[0] - p.x, q[2] - p.z) - 0.7 <= p.max * i * 0.1) return [i * 0.1, i];
    }
    const e = this.path[n - 1] || [this.ball.x, 0, this.ball.z];
    return [Math.hypot(e[0] - p.x, e[2] - p.z) / p.max + 1, n - 1];
  }

  inBox(team, x, z) { return x * -this.dir[team] > this.f.L / 2 - this.f.boxD && Math.abs(z) < this.f.boxW / 2; }

  // ---- people holding a phone ---------------------------------------------

  // A gamepad. in: left stick x,z and whatever is held down. ev: what just happened,
  // { k, down: true } on a press, { k, pow, fin, call } on letting go, or
  // { k: 'skill', x, z } for a flick of the right stick.
  //            with the ball                      without it
  //   pass     short pass                         contain (hold)
  //   shoot    shot (+fin curls, +call chips)     standing tackle
  //   thru     through ball (+call lofts it)      keeper comes out (hold)
  //   lob      lofted pass or cross               sliding tackle
  //   run      sprint                             sprint
  //   fin      modifier                           second defender presses (hold)
  //   call     send a team-mate on a run          change player
  //   guard    shield the ball                    jockey
  play(h, dt) {
    const p = h.p, i = h.in, s = this.sides[h.team], mine = this.owner && this.owner.team === h.team;
    if (!p) return;
    const hasBall = this.owner === p || (this.held && mine), coming = !hasBall && (mine || (!this.owner && (s.chase === p || this.to === p)));
    if (h.queue) { h.queue.t -= dt; if (h.queue.t <= 0) h.queue = null; }
    const down = ['shoot', 'thru', 'lob', 'pass'].find(k => i[k]);
    h.hold = down && (hasBall || coming) && this.phase !== 'dead' ? { k: down, t: (h.hold && h.hold.k === down ? h.hold.t : 0) + dt } : null;
    while (h.ev.length) {
      const e = h.ev.shift(), kick = ['pass', 'shoot', 'thru', 'lob'].includes(e.k);
      if (this.phase === 'dead') continue;
      // A press that already did something (a tackle, say) shouldn't also kick on release.
      if (kick && !e.down && h.spent === e.k) { h.spent = ''; continue; }
      if (hasBall) {
        if (e.k === 'skill') { if (this.owner === p && !this.held && this.phase === 'play') this.trick(p, e.x, e.z); continue; }
        if (e.k === 'call' && e.down) { this.sendRun(p); continue; }
        if (!kick || e.down) continue;
        this.act(this.owner, e, i.x, i.z);
        break;
      }
      if (coming && kick) { if (!e.down) h.queue = { ...e, t: 0.8 }; continue; }
      if (e.k === 'skill') this.swap(h, e.x, e.z);
      if (!e.down) continue;
      if (e.k === 'call') this.swap(h);
      if (kick) h.spent = e.k;
      if (coming || h.p.act || this.phase !== 'play') continue;
      if (e.k === 'shoot') this.lunge(h.p, false);
      if (e.k === 'lob') this.lunge(h.p, true);
    }
    const def = !mine && !coming;
    h.contain = def && !!i.pass && this.owner && !this.held;
    s.press = def && i.fin ? 0.3 : Math.max(0, s.press - dt);
    s.rush = def && i.thru ? 0.3 : Math.max(0, (s.rush || 0) - dt);
  }

  // Ask the best-placed team-mate to go.
  sendRun(p) {
    const d = this.dir[p.team], m = this.mates(p).filter(q => q !== p && q.role !== 'GK' && q.run <= 0 && q.human < 0).sort((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) - a.x * d * 0.6) - (Math.hypot(b.x - p.x, b.z - p.z) - b.x * d * 0.6))[0];
    if (!m) return;
    m.run = 2.4;
    m.tx = clamp(m.x + d * 18, -this.f.L / 2 + 3, this.f.L / 2 - 3);
    m.tz = m.z * 0.85;
    this.on('run', m);
  }

  // A drop of the shoulder: burst away, and maybe leave someone standing.
  trick(p, x, z) {
    if (p.tricks > 0) return;
    const a = Math.hypot(x, z) > 0.2 ? Math.atan2(x, z) : p.face + (this.rng() < 0.5 ? 0.9 : -0.9);
    p.tricks = 1.4;
    p.act = 'trick';
    p.actT = 0;
    p.face = a;
    p.vx = Math.sin(a) * p.max * 1.12;
    p.vz = Math.cos(a) * p.max * 1.12;
    p.spin = Math.sign(wrapPi(a - p.face)) || 1;
    for (const q of this.foes(p)) if (Math.hypot(q.x - p.x, q.z - p.z) < 2.1 && q.role !== 'GK' && this.rng() < 0.6 * p.shot) { q.vx *= 0.15; q.vz *= 0.15; q.act = 'beat'; q.actT = 0; }
    this.on('trick', p);
  }

  // Change player: the next best placed, or whoever is in the direction flicked.
  swap(h, x = 0, z = 0) {
    const b = this.ball, ps = this.sides[h.team].ps.slice(1).filter(p => p.human < 0), lead = b.x + b.vx * 0.4, d = this.dir[1 - h.team], aim = Math.hypot(x, z) > 0.2;
    const cost = p => aim ? Math.abs(wrapPi(Math.atan2(p.x - h.p.x, p.z - h.p.z) - Math.atan2(x, z))) * 14 + Math.hypot(p.x - h.p.x, p.z - h.p.z) : Math.hypot(p.x - lead, p.z - b.z) + (p.x * d < b.x * d ? 5 : 0);
    this.give(h, ps.sort((a, c) => cost(a) - cost(c))[0]);
    this.on('swap', h.p);
  }

  // Put the right person on the ball after possession changes.
  follow(p) {
    const hs = this.humans.filter(h => h.team === p.team);
    if (p.role === 'GK' || !hs.length || p.human >= 0) return;
    const h = hs.find(q => q.lastPass) || hs.sort((a, c) => Math.hypot(a.p.x - p.x, a.p.z - p.z) - Math.hypot(c.p.x - p.x, c.p.z - p.z))[0];
    hs.forEach(q => { q.lastPass = false; });
    const keep = h.hold, q = h.queue;
    this.give(h, p);
    h.queue = q;
    h.hold = keep;
  }

  // ---- kicks --------------------------------------------------------------

  act(p, e, sx, sz) {
    if (!p) return;
    const { k, pow } = e, aim = Math.hypot(sx, sz) > 0.3 ? Math.atan2(sx, sz) : p.face, gift = this.held || (this.phase === 'set' && ['throw', 'goalkick'].includes(this.set.kind));
    if (k === 'shoot' && !gift) this.shoot(p, pow, sx, sz, e.call ? 'chip' : e.fin ? 'curl' : pow > 0.93 ? 'power' : '');
    else this.passTo(p, this.pick(p, aim, k === 'thru', pow), k === 'thru', pow, aim, k === 'lob' || k === 'shoot' || !!e.call);
  }

  pick(p, aim, thru, pow) {
    let best = null, bs = 0.95;
    for (const m of this.mates(p)) {
      if (m === p || (m.role === 'GK' && !thru && Math.abs(wrapPi(Math.atan2(m.x - p.x, m.z - p.z) - aim)) > 0.4)) continue;
      const dx = m.x + m.vx * 0.4 - p.x, dz = m.z + m.vz * 0.4 - p.z, d = Math.hypot(dx, dz), off = Math.abs(wrapPi(Math.atan2(dx, dz) - aim));
      const s = off + Math.abs(d - (8 + pow * 26)) * 0.016 + (d < 3 ? 0.5 : 0) - (m.run > 0 && thru ? 0.25 : 0);
      if (off < 1.0 && s < bs) { bs = s; best = m; }
    }
    return best;
  }

  passTo(p, m, thru, pow, aim, long) {
    const thrown = this.phase === 'set' && this.set.kind === 'throw', d0 = this.dir[p.team];
    let x, z, lob = long || thrown;
    if (m) {
      const d = Math.hypot(m.x - p.x, m.z - p.z), t = 0.25 + d / 15;
      x = m.x + m.vx * t * 0.85;
      z = m.z + m.vz * t * 0.85;
      if (thru) { const lead = clamp(4 + d * 0.3, 5, 11); x += d0 * lead; z += (Math.sign(-m.z) * 0.1 + Math.cos(aim) * 0.3) * lead; m.run = 2.2; m.tx = x; m.tz = z; }
      if (!lob && !thru && d > 14 && this.lane(p, x, z, m) < 0.9) lob = d > 20;
    } else { const d = 7 + pow * 24; x = p.x + Math.sin(aim) * d; z = p.z + Math.cos(aim) * d; }
    x = clamp(x, -this.f.L / 2 + 1, this.f.L / 2 - 1);
    z = clamp(z, -this.f.W / 2 + 1, this.f.W / 2 - 1);
    const e = this.wobble(p, p.pass) * 0.055, dx = x - p.x, dz = z - p.z;
    let d = Math.hypot(dx, dz), a = Math.atan2(dx, dz) + (this.rng() - 0.5) * 2 * e;
    if (thrown) d = Math.min(d, 17);
    if (lob || this.held && d > 20) {
      const T = clamp(0.55 + d * 0.036, 0.6, 2.4), v = d / T * 1.1;
      this.kick(p, Math.sin(a) * v, GRAV * T / 2 - (thrown ? 1.4 : 0), Math.cos(a) * v, 0);
      this.ball.check = 0.45;                          // backspin: it sits up when it lands
      if (thrown) this.ball.y = 1.9;
    } else {
      const k = this.venue.drag, v = Math.min(26, (thru ? 3.2 : 6.5) + d * (k + 0.05));
      this.kick(p, Math.sin(a) * v, 0, Math.cos(a) * v, 0);
    }
    this.to = m;
    this.toT = 3.5;
    this.stats[p.team].passes++;
    const h = this.human(p);
    if (h) h.lastPass = true;
    if (this.offside && m && !['throw', 'goalkick', 'corner'].includes(this.phase === 'set' ? this.set.kind : '')) {
      const line = this.sides[1 - p.team].line;
      this.flag = { team: p.team, off: this.mates(p).filter(q => q !== p && q.x * d0 > line + 0.35 && q.x * d0 > 0) };
    } else this.flag = null;
    this.on('pass', p, m);
    if (m && this.sides[p.team].human) this.follow(m);
    if (this.phase === 'set') this.phase = 'play';
  }

  // How sloppy is this kick? More when hurried, off balance or tired.
  wobble(p, skill) {
    const [, d] = this.near(this.foes(p), p.x, p.z), sp = Math.hypot(p.vx, p.vz);
    return (0.55 + 0.6 * smooth(2.4, 0.7, d) + 0.35 * smooth(4, 8, sp)) * (this.sides[p.team].human ? 0.85 : this.level.err) / skill;
  }

  shoot(p, pow, sx, sz, style = '') {
    const f = this.f, gx = this.goalX(p.team), dx = gx - p.x, d = Math.hypot(dx, p.z), gk = this.foes(p)[0];
    // Stick across the goal picks the side; no stick goes for the bigger gap.
    const side = Math.abs(sz) > 0.25 ? clamp(sz * 1.15, -1, 1) : (gk.z > p.z * 0.25 ? -0.8 : 0.8), n = () => (this.rng() + this.rng() + this.rng() - 1.5) / 1.5;
    const e = this.wobble(p, p.shot) * ({ curl: 0.68, power: 1.35, chip: 0.85 }[style] || 1), tz = side * (f.gw / 2 - (style === 'curl' ? 0.35 : 0.5)) + n() * e * (0.75 + d * 0.115);
    let v = lerp(17, 29, Math.pow(pow, 0.7)) * lerp(0.96, 1.05, p.shot - 0.6), ty = 0.25 + pow * 1.7 + n() * e * (0.3 + d * 0.05) + Math.max(0, pow - 0.85) * 6 * (d / 18);
    if (style === 'curl') v = Math.min(v, 22);
    if (style === 'power') { v = 33; ty *= 0.85; }
    let T = Math.hypot(dx, tz - p.z) / v;
    if (style === 'chip') { T = clamp(0.75 + d * 0.03, 0.8, 1.5); ty = 0.9 + n() * e * 0.8; }
    T = Math.max(T, 0.12);
    const bend = style === 'curl' ? -(Math.sign(tz - p.z * 0.4) || 1) * 9 * -1 * -1 : 0;
    this.kick(p, dx / T * 1.03, d < 4 && style !== 'chip' ? Math.min(2.2, (Math.max(0.1, ty) - BALL_R) / T) : (Math.max(0.1, ty) - BALL_R) / T * 1.03 + GRAV * T / 2, (tz - p.z) / T * 1.03 - bend * T / 2);
    this.ball.bend = bend;
    this.to = null;
    this.flag = null;
    this.shotAt = { t: 0, p, react: lerp(0.36, 0.2, clamp(gk.keep - 0.5, 0, 0.6) / 0.6) + this.rng() * 0.08 + (style === 'curl' ? 0.05 : 0) };
    const st = this.stats[p.team];
    st.shots++;
    if (Math.abs(tz) < f.gw / 2 && ty < f.gh) st.target++;
    this.on('shot', p, { d, pow, style });
    if (this.phase === 'set') this.phase = 'play';
  }

  kick(p, vx, vy, vz) {
    const b = this.ball;
    Object.assign(b, { vx, vy, vz, bend: 0, check: 0 });
    if (this.held) b.y = 1.1;
    b.x = clamp(b.x, -this.f.L / 2 + 0.05, this.f.L / 2 - 0.05);
    b.z = clamp(b.z, -this.f.W / 2 + 0.05, this.f.W / 2 - 0.05);
    this.owner = null;
    this.held = false;
    this.last = p;
    this.beaten = null;
    for (const q of this.all) q.tried = false;
    p.cool = 0.4;
    p.act = this.phase === 'set' && this.set.kind === 'throw' ? 'throw' : 'kick';
    p.actT = 0;
    p.kickH = Math.atan2(vx, vz);
    if (Math.abs(wrapPi(p.kickH - p.face)) < 1.4) p.face = p.kickH;
    this.tick = 0;
    this.on('kick', p, Math.hypot(vx, vy, vz));
  }

  takeSet(p) {
    const s = this.set, d = this.dir[p.team];
    if (s.kind === 'corner') {
      const m = this.mates(p).filter(q => q !== p && q.role !== 'GK').sort((a, c) => Math.abs(a.x - this.goalX(p.team)) - Math.abs(c.x - this.goalX(p.team)))[Math.floor(this.rng() * 2)];
      this.passTo(p, m, false, 0.8, p.face, true);
    } else if (s.kind === 'foul' && Math.abs(this.goalX(p.team) - p.x) < this.f.range && Math.abs(p.z) < this.f.W * 0.3) this.shoot(p, 0.62 + this.rng() * 0.12, 0, 0);
    else { const o = this.options(p); this.passTo(p, o ? o.m : this.pick(p, Math.atan2(d, 0), false, 0.4), false, s.kind === 'goalkick' && (!o || o.v < 0.3) ? 0.8 : 0.3, p.face); }
  }

  // ---- everyone else ------------------------------------------------------

  // Clear metres either side of a pass.
  lane(p, x, z, m) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    let c = 9;
    for (const q of this.foes(p)) {
      const rx = q.x + q.vx * 0.25 - p.x, rz = q.z + q.vz * 0.25 - p.z, a = rx * ux + rz * uz;
      if (a < 0.3 || a > d + 1.5) continue;
      c = Math.min(c, Math.abs(rx * uz - rz * ux) - a * (q.role === 'GK' ? 0.1 : 0.2));
    }
    return c;
  }

  options(p) {
    const d = this.dir[p.team], f = this.f, line = this.sides[1 - p.team].line;
    let best = null;
    for (const m of this.mates(p)) {
      if (m === p) continue;
      const dist = Math.hypot(m.x - p.x, m.z - p.z);
      if (dist < 4 || dist > f.L * 0.55) continue;
      if (this.offside && m.x * d > line + 0.2 && m.x * d > 0) continue;
      const [, space] = this.near(this.foes(p), m.x + m.vx * 0.5, m.z + m.vz * 0.5), c = this.lane(p, m.x + m.vx * 0.5, m.z + m.vz * 0.5, m);
      const gain = (m.x - p.x) * d / f.L, danger = smooth(f.L * 0.5, 6, Math.hypot(this.goalX(p.team) - m.x, m.z));
      let v = clamp(c, -1.5, 1.6) * 0.26 + clamp(space, 0, 6) * 0.05 + gain * (gain > 0 ? 2.3 : 1.2) + danger * 0.5 - dist * 0.007 - (m.role === 'GK' ? 0.4 : 0) + (this.rng() - 0.5) * 0.16;
      if (c < 0.2) v -= 0.45;
      if (!best || v > best.v) best = { m, v, c, thru: m.run > 0 && gain > 0.03 && space > 2 };
    }
    return best;
  }

  think(p) {
    const f = this.f, d = this.dir[p.team], gx = this.goalX(p.team), foes = this.foes(p), dist = Math.hypot(gx - p.x, p.z), [near, press] = this.near(foes.slice(1), p.x, p.z);
    // Shoot?
    const ang = Math.atan2(f.gw / 2 - p.z, Math.abs(gx - p.x)) + Math.atan2(f.gw / 2 + p.z, Math.abs(gx - p.x));
    if (dist < f.range && ang > 0.2) {
      const block = this.lane(p, gx, p.z * 0.1, null), want = smooth(f.range * 1.08, 6, dist) * 0.85 + ang * 0.5 + clamp(block, -0.5, 1.5) * 0.18;
      if (want > 0.5 + this.rng() * 0.42) { this.shoot(p, clamp(0.3 + dist * 0.017 + this.rng() * 0.14, 0.25, 0.8), 0, this.rng() < 0.6 ? 0 : (this.rng() - 0.5) * 2); return; }
    }
    const o = this.options(p);
    // Carry it: look for the clearest way forward.
    let bd = 0, bv = -9;
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a), x = p.x + sx * 4, z = p.z + sz * 4;
      let v = sx * d * 0.75 + (dist < f.range * 1.2 ? (sx * (gx - p.x) + sz * -p.z) / dist * 0.4 : 0);
      const [, s] = this.near(foes, x, z), [, s2] = this.near(foes, p.x + sx * 2, p.z + sz * 2);
      v += clamp(s, 0, 5) * 0.13 + clamp(s2, 0, 2.5) * 0.18;
      if (Math.abs(x) > f.L / 2 - 1 || Math.abs(z) > f.W / 2 - 1) v -= 1.2;
      v += Math.cos(wrapPi(a - p.face)) * 0.12;
      if (v > bv) { bv = v; bd = a; }
    }
    p.dir = bd;
    p.fast = this.near(foes, p.x + Math.sin(bd) * 6, p.z + Math.cos(bd) * 6)[1] > 4.5;
    const need = 0.74 - smooth(4, 1.2, press) * 0.42 - clamp(p.since - 2, 0, 3) * 0.1;
    if (o && p.since > (press < 1.6 ? 0.25 : 0.7) && o.v > need) this.passTo(p, o.m, o.thru, o.c < 0.5 && Math.hypot(o.m.x - p.x, o.m.z - p.z) > 13 ? 0.7 : 0.3, p.face);
    else if (press < 1.3 && p.x * d < -f.L * 0.33 && p.since > 0.5 && this.rng() < 0.5) this.passTo(p, null, false, 0.9, Math.atan2(d, (this.rng() - 0.5) * 1.4));
  }

  // Where each player wants to be right now.
  plan(p, dt) {
    p.cool = Math.max(0, p.cool - dt);
    p.tricks = Math.max(0, (p.tricks || 0) - dt);
    if (p.act) return;
    const f = this.f, s = this.sides[p.team], d = this.dir[p.team], b = this.ball, own = this.owner, h = this.human(p), L = f.L / 2, W = f.W / 2;
    let x, z, sp = 0.72;
    if (this.phase === 'set' && this.set.p === p) { p.wx = p.wz = 0; const q = h && Math.hypot(h.in.x, h.in.z) > 0.3 && this.set.kind !== 'corner'; if (q) p.face += clamp(wrapPi(Math.atan2(h.in.x, h.in.z) - p.face), -4 * dt, 4 * dt); return; }
    // Hands off the pad for a moment? The computer minds your player until you're back.
    if (h) h.idle = Math.hypot(h.in.x, h.in.z) > 0.18 || Object.entries(h.in).some(([k, v]) => k !== 'x' && k !== 'z' && v) || own === p ? 0 : (h.idle || 0) + dt;
    if (h && this.phase !== 'dead' && h.idle < 1.2) {
      const m = Math.hypot(h.in.x, h.in.z), coming = !own && s.chase === p && (this.to === p || m < 0.25);
      if (coming && m < 0.45 && this.path.length) { const q = this.path[Math.min(p.meetAt || 0, this.path.length - 1)]; this.head(p, q[0], q[2], 1); return; }
      if (h.contain && own && own.team !== p.team && m < 0.5) {
        const g = -d * L, gd = Math.hypot(g - own.x, own.z) || 1;
        this.head(p, own.x + own.vx * 0.25 + (g - own.x) / gd * 1.7, own.z + own.vz * 0.25 - own.z / gd * 1.7, 1.08);
        return;
      }
      p.guard = !!h.in.guard;
      const v = m < 0.18 ? 0 : p.max * (p.guard ? 0.6 : 1) * (h.in.run ? (own === p ? 1.1 : 1.2) : own === p ? 0.78 : 0.86) * Math.min(1, m);
      p.wx = m ? h.in.x / m * v : 0;
      p.wz = m ? h.in.z / m * v : 0;
      p.fast = !!h.in.run;
      return;
    }
    if (p.role === 'GK') { this.keeper(p, dt); return; }
    if (own === p) {
      p.since += dt;
      p.think -= dt;
      if (p.think <= 0) { p.think = this.level.think * (0.8 + this.rng() * 0.5); this.think(p); if (this.owner !== p) return; }
      const v = p.max * (p.fast ? 0.98 : 0.74);
      p.wx = Math.sin(p.dir || 0) * v;
      p.wz = Math.cos(p.dir || 0) * v;
      return;
    }
    if (!own && this.phase === 'play' && s.chase === p && this.path.length) {
      const q = this.path[Math.min(p.meetAt || 0, this.path.length - 1)];
      this.head(p, q[0], q[2], 1.12);
      return;
    }
    const att = own ? own.team === p.team : this.last && this.last.team === p.team, bx = b.x * d / L, bz = b.z / W;
    x = d * L * clamp(p.hx * 0.55 + bx * 0.52 + (att ? 0.1 : -0.13), -0.93, 0.9);
    z = W * clamp(p.hz * (att ? 0.92 : 0.66) + bz * (att ? 0.1 : 0.3), -0.94, 0.94);
    if (this.phase === 'set' && this.set.kind === 'corner') {
      const g = Math.sign(this.set.p.x) * L, mine = this.set.p.team === p.team, k = p.id % 5;
      if (mine ? p.role !== 'D' || k === 2 : true) { x = g - Math.sign(g) * (mine ? 4 + k * 1.7 : 3 + k * 1.5); z = (k - 2) * f.gw * 0.42; }
    } else if (att && own) {
      p.runT -= dt;
      if (p.runT <= 0) { p.runT = 1.6 + this.rng() * 3; if (p.role !== 'D' && own !== p) { p.run = 2; p.tx = p.x + d * (9 + this.rng() * 8); p.tz = clamp(p.z + (this.rng() - 0.6) * Math.sign(p.z || 1) * 9, -W + 2, W - 2); } }
      if (p.run > 0) { p.run -= dt; x = p.tx; z = p.tz; sp = 1.1; }
      else {
        // Offer an angle: step off anyone standing in the passing lane.
        const dist = Math.hypot(p.x - own.x, p.z - own.z);
        if (dist < f.L * 0.35 && this.lane(own, p.x, p.z, p) < 0.8) { const nx = (p.z - own.z) / dist, nz = -(p.x - own.x) / dist, k = p.id % 2 ? 1 : -1; x += nx * 4 * k; z += nz * 4 * k; }
        if (dist < 5) { x += (p.x - own.x) / dist * 5; z += (p.z - own.z) / dist * 5; }
      }
      if (this.offside) { const lim = this.sides[1 - p.team].line - 0.4; if (x * d > lim && x * d > 0) x = d * lim; }
      x = clamp(x, -L + 2, L - 2);
    } else if (own && this.phase === 'play') {
      const g = -d * L;
      if (s.chase === p || (s.press > 0 && s.second === p)) {
        // Press: get goal-side, then bite.
        const dist = Math.hypot(own.x - p.x, own.z - p.z), ahead = clamp(dist * 0.1, 0.1, 0.6), gd = Math.hypot(g - own.x, own.z) || 1;
        x = own.x + own.vx * ahead + (g - own.x) / gd * (dist > 2 ? 0.9 : 0.35);
        z = own.z + own.vz * ahead - own.z / gd * (dist > 2 ? 0.9 : 0.35);
        const teamHuman = s.human && this.humans.some(q => q.team === p.team);
        if (dist < 1.55 && !this.held && this.rng() < dt * (teamHuman ? 0.6 : 0.8 * this.level.steal)) { this.lunge(p, this.rng() < 0.3); return; }
        this.head(p, x, z, dist > 5 ? 1.12 : 1, teamHuman && !(s.press > 0) ? 1.1 : 0);
        return;
      }
      if (s.second === p) { const gd = Math.hypot(g - own.x, own.z) || 1; x = own.x + (g - own.x) / gd * 5.5; z = own.z - own.z / gd * 5.5; sp = 0.95; }
      else {
        const [m, md] = this.near(this.foes(p).slice(1).filter(q => q !== own), x, z);
        if (m && md < 13) { const gd = Math.hypot(g - m.x, m.z) || 1, k = 0.6; x = lerp(x, m.x + (g - m.x) / gd * 1.5, k); z = lerp(z, m.z - m.z / gd * 1.5, k); }
        sp = p.x * d > b.x * d ? 1.08 : 0.86;
      }
    }
    // Give a free kick, throw or corner room to breathe.
    if (this.phase === 'set' && this.set.p.team !== p.team) { const dx = x - b.x, dz = z - b.z, q = Math.hypot(dx, dz) || 1; if (q < f.away) { x = b.x + dx / q * f.away; z = b.z + dz / q * f.away; } if (this.set.kind === 'kickoff' && x * d > -1) x = -d; }
    if (this.phase === 'set' && this.set.kind === 'kickoff' && x * d > -0.5) x = -0.5 * d;
    this.head(p, x, z, sp);
  }

  head(p, x, z, k, stop = 0) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), v = p.max * k * smooth(0.1, 2.2, d - stop + 0.35);
    if (d < 0.35 || d < stop) { p.wx = p.wz = 0; return; }
    p.wx = dx / d * v;
    p.wz = dz / d * v;
  }

  keeper(p, dt) {
    const f = this.f, d = this.dir[p.team], gx = -d * f.L / 2, b = this.ball, own = this.owner, sh = this.shotAt;
    if (own === p) {
      p.since += dt;
      p.wx = p.wz = 0;
      if (this.held && p.since > (this.sides[p.team].human ? 2.6 : 1.5)) { const o = this.options(p), aim = Math.atan2(d, 0); p.face = aim; this.passTo(p, o && o.v > 0.1 ? o.m : this.pick(p, aim, false, 0.9), false, o && o.c > 1 ? 0.3 : 0.85, aim); }
      else if (!this.held && p.since > 0.4) { const o = this.options(p); this.passTo(p, o ? o.m : null, false, o && o.c > 1 ? 0.3 : 0.9, Math.atan2(d, 0)); }
      return;
    }
    // A ball on its way towards goal
    if (!own && b.vx * -d > 4 && this.phase === 'play') {
      const t = (gx - d * -0.7 - b.x) / b.vx;
      if (t > 0 && t < 1.5) {
        const z = b.z + b.vz * t, y = b.y + b.vy * t - GRAV * t * t / 2;
        if (Math.abs(z) < f.gw / 2 + 0.9 && y < f.gh + 0.7) {
          if (sh) { sh.t += dt; if (sh.t < sh.react) { p.wx = p.wz = 0; return; } }
          const need = z - p.z;
          if (Math.abs(need) > 0.75 && t < 0.62) {
            p.act = 'dive';
            p.actT = 0;
            p.side = Math.sign(need);
            p.high = y > 1.1;
            p.vz = clamp(need / Math.max(0.22, t), -1, 1) * 0 + Math.sign(need) * Math.min(Math.abs(need) / Math.max(0.2, t), 6.9 * p.keep);
            p.vx = 0;
            this.on('dive', p);
            return;
          }
          this.head(p, gx + d * 0.8, z, 1.05);
          return;
        }
      }
    }
    // Come and collect it
    const s = this.sides[p.team], loose = !own && s.chase === p && s.eta < (this.sides[1 - p.team].eta || 9) + 0.15 && this.path.length;
    if (loose && this.phase === 'play') { const q = this.path[Math.min(p.meetAt || 0, this.path.length - 1)]; if (this.inBox(p.team, q[0], q[2])) { this.head(p, q[0], q[2], 1.12); return; } }
    const bd = Math.hypot(b.x - gx, b.z);
    if (own && own.team !== p.team && this.inBox(p.team, own.x, own.z)) {
      const [, cover] = this.near(s.ps.slice(1), lerp(own.x, gx, 0.35), own.z * 0.65);
      if ((cover > 3 && bd < f.boxD * 0.95) || s.rush > 0) { this.head(p, own.x + own.vx * 0.15, own.z + own.vz * 0.15, 1); return; }
    }
    const r = clamp(bd * 0.13, 0.7, f.boxD * 0.42), ux = (b.x - gx) / (bd || 1), uz = b.z / (bd || 1);
    this.head(p, gx + ux * r, clamp(uz * r, -f.gw / 2, f.gw / 2), 0.9);
    if (Math.hypot(p.wx, p.wz) < 1.5) p.face += wrapPi(Math.atan2(b.x - p.x, b.z - p.z) - p.face) * Math.min(1, dt * 8);
  }

  lunge(p, slide = true) {
    const b = this.ball, a = Math.atan2(b.x + b.vx * 0.12 - p.x, b.z + b.vz * 0.12 - p.z);
    const face = Math.abs(wrapPi(a - p.face)) < 1.3 || Math.hypot(b.x - p.x, b.z - p.z) < 1.6 ? a : p.face;
    p.act = 'tackle';
    p.actT = 0;
    p.face = face;
    p.won = false;
    p.slide = slide;
    const v = Math.max(slide ? 8.6 : 6.4, Math.hypot(p.vx, p.vz));
    p.vx = Math.sin(face) * v;
    p.vz = Math.cos(face) * v;
    this.on('lunge', p);
  }

  moveAll(dt) {
    const f = this.f, edge = this.cage ? -0.5 : 2.6;
    for (const p of this.all) {
      if (p.act) {
        p.actT += dt;
        const len = { kick: 0.32, throw: 0.4, tackle: p.slide ? (p.won ? 0.6 : 1.1) : (p.won ? 0.35 : 0.55), trick: 0.34, beat: 0.5, dive: 0.95, fall: 1.1, head: 0.5 }[p.act] || 0.5;
        const slow = p.act === 'tackle' ? (p.actT > (p.slide ? 0.4 : 0.25) ? 7 : 1.2) : p.act === 'trick' ? 0.4 : p.act === 'dive' ? (p.actT > 0.42 ? 9 : 0) : p.act === 'fall' ? 5 : p.act === 'kick' ? 2.2 : 3;
        p.vx *= Math.exp(-dt * slow);
        p.vz *= Math.exp(-dt * slow);
        if (p.act === 'head') p.y = Math.max(0, Math.sin(p.actT / 0.5 * Math.PI) * 0.45);
        if (p.actT >= len) { p.act = null; p.y = 0; }
      } else {
        const dx = (p.wx || 0) - p.vx, dz = (p.wz || 0) - p.vz, q = Math.hypot(dx, dz), a = (this.owner === p ? 21 : 27) * dt;
        if (q > a) { p.vx += dx / q * a; p.vz += dz / q * a; } else { p.vx = p.wx || 0; p.vz = p.wz || 0; }
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 0.8) { const t = wrapPi(Math.atan2(p.vx, p.vz) - p.face); p.face += clamp(t, -13 * dt, 13 * dt); }
        else if (this.phase !== 'goal' && !(this.set && this.set.p === p && this.phase === 'set')) p.face += clamp(wrapPi(Math.atan2(this.ball.x - p.x, this.ball.z - p.z) - p.face), -6 * dt, 6 * dt);
      }
      p.x = clamp(p.x + p.vx * dt, -f.L / 2 - edge, f.L / 2 + edge);
      p.z = clamp(p.z + p.vz * dt, -f.W / 2 - edge, f.W / 2 + edge);
      p.stride += Math.hypot(p.vx, p.vz) * dt * (1.55 - Math.min(0.55, Math.hypot(p.vx, p.vz) * 0.06));
    }
    if (this.phase === 'pen') return;
    for (let i = 0; i < this.all.length; i++) for (let j = i + 1; j < this.all.length; j++) {
      const a = this.all[i], c = this.all[j], dx = c.x - a.x, dz = c.z - a.z, q = dx * dx + dz * dz;
      if (q > 0.5 || q < 1e-6 || a.act === 'tackle' || c.act === 'tackle') continue;
      const d = Math.sqrt(q), o = (0.707 - d) / 2;
      a.x -= dx / d * o; a.z -= dz / d * o;
      c.x += dx / d * o; c.z += dz / d * o;
    }
  }

  // ---- ball ---------------------------------------------------------------

  carry(dt) {
    const p = this.owner, b = this.ball;
    if (!p) return;
    if (this.held) { b.x = p.x + Math.sin(p.face) * 0.4; b.z = p.z + Math.cos(p.face) * 0.4; b.y = 1.15; b.vx = b.vy = b.vz = 0; return; }
    if (this.phase === 'set') { if (this.set.kind === 'throw') { b.x = p.x; b.z = p.z; b.y = 2.05; } return; }
    const sp = Math.hypot(p.vx, p.vz), lead = 0.42 + (0.5 + 0.5 * Math.sin(p.stride * 2)) * sp * (p.fast ? 0.085 : 0.045);
    const x = p.x + Math.sin(p.face) * lead, z = p.z + Math.cos(p.face) * lead, k = 1 - Math.exp(-dt * 20), ox = b.x, oz = b.z;
    b.x += (x - b.x) * k + p.vx * dt * (1 - k);
    b.z += (z - b.z) * k + p.vz * dt * (1 - k);
    b.y += (BALL_R - b.y) * k;
    b.roll += Math.hypot(b.x - ox, b.z - oz) / BALL_R;
    b.vx = p.vx; b.vz = p.vz; b.vy = 0;
  }

  fly(b, dt) {
    const air = b.y > BALL_R + 0.02 || b.vy > 0.6;
    if (air) {
      b.vy -= GRAV * dt;
      const k = Math.exp(-dt * 0.1);
      b.vx *= k;
      b.vz *= k;
    } else {
      const k = Math.exp(-dt * this.venue.drag), v = Math.hypot(b.vx, b.vz), c = v > 0 ? Math.max(0, 1 - 0.7 * dt / v) : 0;
      b.vx *= k * c;
      b.vz *= k * c;
      b.vy = 0;
    }
    if (b.bend) b.vz += b.bend * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.y < BALL_R) { b.y = BALL_R; b.bend = 0; if (b.vy < -1.3) { const c = b.check || 0.84; b.check = 0; b.vy *= -this.venue.bounce; b.vx *= c; b.vz *= c; return true; } b.vy = 0; }
    return false;
  }

  ballStep(dt, idle) {
    const b = this.ball, f = this.f, L = f.L / 2, W = f.W / 2;
    if (this.owner) { this.carry(dt); if (this.phase === 'play' && !this.held) this.bounds(b.x, b.z); return; }
    const ox = b.x, oy = b.y, oz = b.z;
    if (this.fly(b, dt)) this.on('bounce', null, Math.abs(b.vy));
    b.roll += Math.hypot(b.x - ox, b.z - oz) / BALL_R;
    if (this.toT > 0) { this.toT -= dt; if (this.toT <= 0) this.to = null; }
    // Inside the net
    if (this.inNet) {
      const s = Math.sign(this.inNet), back = L + 1.7;
      if (b.x * s > back) { b.x = s * back; b.vx *= -0.12; b.vz *= 0.3; }
      if (b.x * s < L + 0.2) { b.x = s * (L + 0.2); b.vx = 0; }
      if (Math.abs(b.z) > f.gw / 2 - 0.12) { b.z = Math.sign(b.z) * (f.gw / 2 - 0.12); b.vz *= -0.15; }
      if (b.y > f.gh - 0.12) { b.y = f.gh - 0.12; b.vy = 0; }
      return;
    }
    if (this.cage) {
      if (Math.abs(b.z) > W) { b.z = Math.sign(b.z) * W; b.vz *= -0.72; this.on('wall', null, Math.abs(b.vz)); }
      if (b.y > 5) { b.y = 5; b.vy *= -0.4; }
    }
    if (Math.abs(b.x) > L && Math.abs(ox) <= L) {
      const u = (L - Math.abs(ox)) / Math.max(1e-6, Math.abs(b.x) - Math.abs(ox)), z = lerp(oz, b.z, u), y = lerp(oy, b.y, u), az = Math.abs(z), s = Math.sign(b.x);
      const post = Math.abs(az - f.gw / 2) < 0.16 && y < f.gh + 0.1, bar = Math.abs(y - f.gh) < 0.15 && az < f.gw / 2 + 0.1;
      if (post || bar) {
        b.x = s * (L - 0.05);
        b.vx *= -0.55;
        if (bar) b.vy = (y > f.gh ? 1 : -1) * Math.abs(b.vx) * 0.3;
        if (post) b.vz += Math.sign(az - f.gw / 2) * Math.sign(z) * 3;
        this.on('post');
        return;
      }
      if (az < f.gw / 2 && y < f.gh) { this.inNet = s; if (!idle) this.goal(s); return; }
      if (this.cage) { b.x = s * L; b.vx *= -0.7; this.on('wall', null, Math.abs(b.vx)); return; }
    }
    if (!idle && !this.cage) this.bounds(b.x, b.z);
  }

  bounds(x, z) {
    const f = this.f, L = f.L / 2, W = f.W / 2, last = this.last ? this.last.team : 0;
    if (this.cage || (Math.abs(x) <= L + 0.1 && Math.abs(z) <= W + 0.1)) return;
    this.shotAt = null;
    if (Math.abs(z) > W + 0.1 && Math.abs(x) <= L) { this.dead('throw', 1 - last, clamp(x, -L + 1, L - 1), Math.sign(z) * W); return; }
    const s = Math.sign(x), defender = this.dir[0] === s ? 1 : 0;
    if (last === defender) { this.stats[1 - defender].corners++; this.dead('corner', 1 - defender, s * (L - 0.3), Math.sign(z || 1) * (W - 0.3)); }
    else this.dead('goalkick', defender, s * (L - f.boxD * 0.4), Math.sign(z || 1) * f.gw * 0.6);
  }

  goal(s) {
    const team = this.dir[0] === s ? 0 : 1, sh = this.last && this.last.team === team ? this.last : (this.shotAt && this.shotAt.p.team === team ? this.shotAt.p : null);
    this.score[team]++;
    this.conceded = 1 - team;
    this.scorer = sh;
    this.phase = 'goal';
    this.wait = 9.5;
    this.shotAt = null;
    this.goals.push({ team, name: sh ? sh.name : `${this.last ? this.last.name : ''} (own goal)`, min: this.minute() });
    this.on('goal', sh, { team, own: !sh });
  }

  minute() { return Math.min(90, Math.floor(this.t / this.half * 45) + (this.period === 2 ? 45 : 0) + 1); }

  celebrate(dt) {
    if (this.phase !== 'goal') { for (const p of this.all) { p.wx = p.wz = 0; } return; }
    const c = this.scorer, f = this.f, cx = c ? Math.sign(this.ball.x) * (f.L / 2 - 4) : 0, cz = c ? (c.z > 0 ? 1 : -1) * (f.W / 2 - 3) : 0;
    for (const p of this.all) {
      if (p.act) continue;
      if (c && p === c) this.head(p, cx, cz, 0.85);
      else if (c && p.team === c.team && p.role !== 'GK') this.head(p, c.x + Math.sin(p.id * 2.1) * 1.7, c.z + Math.cos(p.id * 2.1) * 1.7, 0.9);
      else { p.wx = p.wz = 0; }
    }
  }

  // Tackles, both the button and the everyday nibbling.
  challenge(dt) {
    const o = this.owner, b = this.ball;
    if (!o || this.held) return;
    if (o.act === 'trick' && this.rng() < 0.8) return;
    for (const p of this.foes(o)) {
      const d = Math.hypot(p.x - b.x, p.z - b.z), front = Math.cos(wrapPi(Math.atan2(p.x - o.x, p.z - o.z) - o.face));
      if (p.act === 'tackle') {
        if (p.won || p.actT > 0.5) continue;
        if (d < 1.0) {
          if (this.rng() < clamp((front > -0.2 ? (p.slide ? 0.85 : 0.7) : 0.42) * p.steal * (o.act === 'trick' ? 0.35 : 1), 0.2, 0.95)) { p.won = true; this.win(p, o, this.rng() < 0.6); return; }
          p.won = true;
          if (front < 0.1 && this.rng() < (p.slide ? 0.6 : 0.2)) { this.foul(p, o); return; }
          p.won = false;
          p.actT = Math.max(p.actT, 0.5);
        } else if (p.slide && Math.hypot(p.x - o.x, p.z - o.z) < 0.75 && front < -0.1) { this.foul(p, o); return; }
      } else if (!p.act && d < (p.role === 'GK' ? 1.35 : 0.85)) {
        const me = this.human(p), om = this.human(o), rate = (om && om.in.guard ? 0.35 : 1) * (me && (me.in.guard || me.contain) ? 1.35 : 1) * (p.role === 'GK' ? 3.4 : 1.15) * p.steal * (front > 0.2 ? 1.25 : 0.45) * (o.fast ? 1.35 : 1) * (this.sides[p.team].human ? (me ? 1.15 : 0.8) : this.level.steal);
        if (this.rng() < rate * dt) { this.win(p, o, true); return; }
      }
    }
  }

  win(p, o, clean) {
    this.stats[p.team].tackles++;
    this.on('won', p, o);
    o.cool = 0.5;
    if (clean) this.take(p);
    else { this.owner = null; this.last = p; p.cool = 0.15; const a = p.face + (this.rng() - 0.5) * 1.6; Object.assign(this.ball, { vx: Math.sin(a) * 6.5, vz: Math.cos(a) * 6.5, vy: 1 }); this.tick = 0; }
    if (this.rng() < 0.3) { o.act = 'fall'; o.actT = 0; }
  }

  foul(p, o) {
    if (this.cage && this.rng() < 0.5) return;
    this.stats[p.team].fouls++;
    o.act = 'fall';
    o.actT = 0;
    const pen = this.inBox(p.team, o.x, o.z);
    this.on('foul', p, { on: o, pen });
    this.dead(pen ? 'pen' : 'foul', o.team, o.x, o.z);
  }

  take(p, hands) {
    const h = this.human(p);
    if (this.to === p && this.last && this.last.team === p.team && this.last !== p) this.stats[p.team].done++;
    if (this.flag && this.flag.team === p.team && this.flag.off.includes(p)) { this.flag = null; this.on('offside', p); this.dead('offside', 1 - p.team, p.x, p.z); return; }
    const changed = !this.last || this.last.team !== p.team;
    this.flag = null;
    this.owner = p;
    this.held = !!hands;
    this.last = p;
    this.to = null;
    this.shotAt = null;
    p.since = 0;
    p.think = hands ? 0 : this.level.think * 0.7;
    p.dir = Math.hypot(p.vx, p.vz) > 1 ? Math.atan2(p.vx, p.vz) : p.face;
    p.run = 0;
    if (this.sides[p.team].human) this.follow(p);
    if (changed) { this.on('turnover', p); for (const q of this.humans) if (q.team !== p.team && !this.owner.fake) this.swap(q); }
    const g = this.human(p) || h;
    if (g && g.queue) { const q = g.queue; g.queue = null; this.act(p, q, g.in.x, g.in.z); }
  }

  // Loose ball: who gets there, and what do they do with it?
  touch() {
    const b = this.ball;
    if (this.owner || this.phase !== 'play') return;
    const v = Math.hypot(b.vx, b.vy, b.vz);
    let best = null, bd = 9;
    for (const p of this.all) {
      if (p.cool > 0 || p.act === 'fall' || (p.act === 'tackle' && p.actT > 0.5)) continue;
      const box = p.role === 'GK' && this.inBox(p.team, p.x, p.z);
      let d = Math.hypot(p.x - b.x, p.z - b.z);
      if (box) {
        if (this.beaten === p) continue;
        const reach = p.act === 'dive' ? Math.hypot(b.x - p.x, Math.max(0, Math.abs(b.z - p.z - p.side * 0.75 * Math.min(1, p.actT * 4)) - 0.55)) : d;
        const threat = b.vx * -this.dir[p.team] > 5;
        if (reach < (threat ? 0.62 : 0.95) && b.y < 2.55) { this.save(p, v, threat); return; }
        continue;
      }
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    const p = best, h = this.human(p), reach = p.act === 'tackle' ? 1.15 : 0.8;
    if (bd > reach) return;
    if (b.y > 1.35 && b.y < 2.5) {
      if (p.act) return;
      p.act = 'head';
      p.actT = 0.1;
      const want = h && h.queue ? h.queue.k : null, gx = this.goalX(p.team), dist = Math.hypot(gx - p.x, p.z), d = this.dir[p.team];
      if (h) h.queue = null;
      if (want === 'shoot' || (!want && !h && dist < this.f.boxD * 0.85)) {
        const T = dist / 14, e = (this.rng() - 0.5) * 2.6 / p.shot, tz = (this.rng() < 0.5 ? -1 : 1) * this.f.gw * 0.32 + e;
        this.kick(p, (gx - p.x) / T, 1 + T * 4 - b.y * 0.5, (tz - p.z) / T, 0);
        this.stats[p.team].shots++;
        if (Math.abs(tz) < this.f.gw / 2) this.stats[p.team].target++;
        this.shotAt = { t: 0, p, react: 0.24 };
        this.on('shot', p, { d: dist, pow: 0.5, head: true });
      } else {
        const m = this.pick(p, h && Math.hypot(h.in.x, h.in.z) > 0.3 ? Math.atan2(h.in.x, h.in.z) : Math.atan2(d, 0), false, 0.1), a = m ? Math.atan2(m.x - p.x, m.z - p.z) : Math.atan2(d, (this.rng() - 0.5) * 2);
        this.kick(p, Math.sin(a) * 9, 1.5, Math.cos(a) * 9, 0);
        this.to = m;
        this.toT = 2;
      }
      p.act = 'head';
      p.actT = 0.1;
      return;
    }
    if (b.y >= 1.35) return;
    const rel = Math.hypot(b.vx - p.vx, b.vz - p.vz), mine = this.to === p || (this.last && this.last.team === p.team);
    // One chance to cut out each pass or shot: harder when it's quick or point-blank.
    if (!mine && rel > 7) {
      if (p.tried) return;
      p.tried = true;
      const close = this.last ? Math.hypot(p.x - this.last.x, p.z - this.last.z) : 9;
      if (this.rng() > clamp(1.25 - rel * 0.048, 0.12, 0.9) * (close < 2.2 ? 0.45 : 1) * p.steal * (this.sides[p.team].human ? 1 : clamp(this.level.steal, 0.6, 1.2))) return;
    }
    // Too hot to handle: it comes off you.
    if (rel > (mine ? 27 : 15) || (!mine && rel > 11 && this.rng() < 0.4)) {
      const a = Math.atan2(b.vx, b.vz) + Math.PI + (this.rng() - 0.5) * 2.2, w = rel * 0.3;
      Object.assign(b, { vx: Math.sin(a) * w, vz: Math.cos(a) * w, vy: 1.5 + this.rng() * 2 });
      this.last = p;
      p.cool = 0.3;
      this.shotAt = null;
      this.tick = 0;
      this.on('block', p);
      return;
    }
    if (p.act === 'tackle') { this.stats[p.team].tackles++; p.won = true; }
    this.take(p);
  }

  save(p, v, threat) {
    const b = this.ball, d = this.dir[p.team], ok = !threat || this.rng() < clamp((1.2 - Math.max(0, v - 15) * 0.017 - (p.act === 'dive' ? 0.08 : 0)) * p.keep, 0.1, 0.97);
    if (!ok) { this.beaten = p; return; }
    if (threat && this.shotAt) { this.stats[p.team].saves++; this.on('save', p, { v, dive: p.act === 'dive' }); }
    if (v < 17 || (p.act !== 'dive' && v < 23)) { p.act = p.act === 'dive' ? p.act : null; this.take(p, true); return; }
    const side = p.act === 'dive' ? p.side : (b.z > p.z ? 1 : -1);
    // Pushed round the post, or back into play.
    const wide = this.rng() < 0.45;
    Object.assign(b, { vx: wide ? -d * (3 + this.rng() * 3) : d * (3 + this.rng() * 5), vz: side * (wide ? 9 + this.rng() * 4 : 4 + this.rng() * 6), vy: wide ? 3.5 + this.rng() * 2 : 2 + this.rng() * 2.5, bend: 0, check: 0 });
    this.last = p;
    this.beaten = null;
    this.shotAt = null;
    p.cool = 0.5;
    this.tick = 0;
  }

  // ---- penalties ----------------------------------------------------------

  nextPen() {
    const S = this.pens.score, n = S[0].length + S[1].length, team = (n + this.pens.first) % 2;
    this.startPen(team, false);
  }

  startPen(team, inMatch) {
    const f = this.f, end = inMatch ? this.dir[team] : 1, ps = this.sides[team].ps.slice(1).sort((a, b) => b.shot - a.shot);
    const k = inMatch ? 0 : this.pens.score[team].length % ps.length, p = ps[k], g = this.sides[1 - team].ps[0], x = end * (f.L / 2 - f.spot);
    for (const q of this.all) { q.act = null; q.wx = q.wz = q.vx = q.vz = q.y = 0; if (q === p || q === g) continue; const i = q.id % 20; q.x = x - end * (f.boxD - f.spot + 3 + (i % 3)) ; q.z = (q.team ? 1 : -1) * (2 + i * 1.5); q.face = Math.atan2(end, 0); }
    if (!inMatch) for (const s of this.sides) if (s.team !== team) { s.ps.slice(1).forEach((q, i) => { q.x = 6 * end * 0 - end * 2; q.z = 3 + i * 1.1; }); } else s.ps.slice(1).forEach((q, i) => { if (q !== p) { q.x = -end * 2; q.z = -3 - i * 1.1; } });
    Object.assign(p, { x: x - end * 2.6, z: 0.9, face: Math.atan2(end, -0.25) });
    Object.assign(g, { x: end * (f.L / 2 - 0.25), z: 0, face: Math.atan2(-end, 0) });
    Object.assign(this.ball, { x, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0, bend: 0, check: 0 });
    this.inNet = 0;
    this.owner = null;
    this.held = false;
    const pickH = (t, key) => { const hs = this.humans.filter(h => h.team === t); if (!hs.length) return null; const n = this.pens ? this.pens.score[t].length : 0; return hs[(n + (key === 'g' ? 1 : 0)) % hs.length]; };
    this.humans.forEach(h => { h.swipe = null; });
    this.pen = { team, end, p, g, inMatch, t: 0, step: 'aim', shooter: pickH(team, 's'), diver: pickH(1 - team, 'g'), shot: null, dive: null };
    this.phase = 'pen';
    this.on('pen', p, this.pen);
  }

  // Swipes arrive as { x: -1..1 across the goal as the taker sees it, y: 0..1 height, pow: 0..1 }
  penStep(dt) {
    const q = this.pen, f = this.f, b = this.ball, right = q.end;        // taker's right is +z when shooting towards +x
    q.t += dt;
    if (q.step === 'aim') {
      if (q.diver && q.diver.swipe) { q.dive = q.diver.swipe; q.diver.swipe = null; this.on('locked', null, q.diver); }
      if (q.shooter && q.shooter.swipe && q.t > 0.8) { q.shot = q.shooter.swipe; q.shooter.swipe = null; }
      else if (!q.shooter && q.t > 2 + (q.diver ? 2.2 : 0)) q.shot = { x: (this.rng() < 0.5 ? -1 : 1) * (0.35 + this.rng() * 0.65), y: this.rng() * 0.9, pow: 0.5 + this.rng() * 0.4 };
      else if (q.t > 12) q.shot = { x: (this.rng() - 0.5) * 1.4, y: 0.3, pow: 0.5 };
      if (q.shot) {
        const n = () => (this.rng() + this.rng() - 1), wild = 0.18 + Math.max(0, q.shot.pow - 0.75) * 1.5 + (q.shooter ? 0 : 0.13 * this.level.err);
        q.tz = right * (q.shot.x * (f.gw / 2 - 0.28) + n() * wild);
        q.ty = clamp(0.2 + q.shot.y * (f.gh - 0.45) + n() * wild * 0.8, BALL_R, 9);
        if (!q.dive) { const read = this.rng() < 0.27 * q.g.keep; q.dive = read ? { x: q.shot.x + n() * 0.3, y: q.shot.y + n() * 0.3 } : { x: [-0.8, 0, 0.8][Math.floor(this.rng() * 3)], y: this.rng() * 0.8 }; }
        q.dz = right * clamp(q.dive.x, -1, 1) * (f.gw / 2 - 0.9);
        q.dy = 0.3 + clamp(q.dive.y, 0, 1) * 1.5;
        q.step = 'run';
        q.t = 0;
      }
    } else if (q.step === 'run') {
      this.head(q.p, b.x - q.end * 0.35, b.z + 0.12, 0.75);
      if (q.t > 0.72 || Math.hypot(q.p.x - b.x, q.p.z - b.z) < 0.75) {
        const v = lerp(17, 28, q.shot.pow), T = f.spot / v;
        q.p.act = 'kick'; q.p.actT = 0; q.p.wx = q.p.wz = 0;
        Object.assign(b, { vx: q.end * v, vz: q.tz / T, vy: (q.ty - BALL_R) / T + GRAV * T / 2 });
        q.saved = Math.abs(q.tz - q.dz) < 0.78 + (1 - q.shot.pow) * 0.4 && Math.abs(q.ty - q.dy) < 0.85 && Math.abs(q.tz) < f.gw / 2 + 0.1 && q.ty < f.gh + 0.1;
        q.step = 'fly';
        q.t = 0;
        q.T = T;
        this.on('kick', q.p, v);
        if (Math.abs(q.dz) > 0.5) { q.g.act = 'dive'; q.g.actT = 0; q.g.side = Math.sign(q.dz); q.g.high = q.dy > 1.1; q.g.vz = (q.dz - q.g.side * 0.75) / Math.max(0.3, T); if (Math.sign(q.g.vz) !== q.g.side) q.g.vz = 0; }
        this.on('shot', q.p, { d: f.spot, pow: q.shot.pow, pen: true });
      }
    } else if (q.step === 'fly') {
      const before = this.score.slice(), s0 = this.phase;
      if (q.saved && !q.hit && q.t > q.T * 0.93) { q.hit = true; Object.assign(b, { vx: -q.end * 4, vz: Math.sign(q.tz || 1) * 5, vy: 2.4 }); this.on('save', q.g, { v: 20, dive: true }); }
      this.ballStep(dt, true);
      if (!q.done && (this.inNet || q.t > q.T + 0.5)) {
        q.done = true;
        q.in = !!this.inNet && !q.saved;
        q.t = 0;
        q.step = 'res';
        if (q.inMatch && q.in) { this.last = q.p; this.stats[q.team].shots++; this.stats[q.team].target++; this.goal(q.end); return; }
        if (!q.inMatch) this.pens.score[q.team].push(q.in ? 1 : 0);
        this.on('penres', q.p, q);
      }
    } else if (q.step === 'res') {
      this.ballStep(dt, true);
      if (q.t > 2.2) {
        if (q.inMatch) { this.inNet = 0; if (this.cage) this.setPiece('goalkick', 1 - q.team, q.end * (f.L / 2 - f.boxD * 0.4), f.gw * 0.6); else { this.dead('goalkick', 1 - q.team, q.end * (f.L / 2 - f.boxD * 0.4), f.gw * 0.6); this.wait = 0.2; } return; }
        const w = this.penWinner();
        if (w !== null) { this.pens.winner = w; this.phase = 'full'; this.on('full'); } else this.nextPen();
      }
    }
  }

  penWinner() {
    const [a, b] = this.pens.score, sa = a.reduce((x, y) => x + y, 0), sb = b.reduce((x, y) => x + y, 0), la = Math.max(0, 5 - a.length), lb = Math.max(0, 5 - b.length);
    if (a.length <= 5 && b.length <= 5) { if (sa > sb + lb) return 0; if (sb > sa + la) return 1; return null; }
    return a.length === b.length && sa !== sb ? (sa > sb ? 0 : 1) : null;
  }

  winner() { if (this.pens && this.pens.winner !== undefined) return this.pens.winner; return this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1; }
}
