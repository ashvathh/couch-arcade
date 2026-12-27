// Race rules: driving, clockwork drifting, gadgets, rivals, laps. No drawing here.

const RACERS = [
  { id: 'gherkin', name: 'Gherkin', animal: 'frog', a: '#4f9d3a', b: '#f5b21a', speed: 0, accel: 1, turn: 1, weight: 1 },
  { id: 'saffron', name: 'Saffron', animal: 'fox', a: '#f07a1c', b: '#1d2433', speed: 1, accel: 0, turn: 1, weight: 0 },
  { id: 'crumpet', name: 'Crumpet', animal: 'bear', a: '#8a5a34', b: '#e23d28', speed: 2, accel: -1, turn: -1, weight: 3 },
  { id: 'damson', name: 'Damson', animal: 'owl', a: '#6b3f8f', b: '#7fd6c8', speed: 1, accel: 1, turn: 0, weight: 1 },
  { id: 'anchovy', name: 'Anchovy', animal: 'penguin', a: '#2c5aa8', b: '#fff3d6', speed: 0, accel: 1, turn: 1, weight: 1 },
  { id: 'dottie', name: 'Dottie', animal: 'ladybird', a: '#d8262f', b: '#1d2433', speed: -1, accel: 2, turn: 1, weight: 0 },
  { id: 'custard', name: 'Custard', animal: 'duck', a: '#f7cf2e', b: '#0d7c7c', speed: 1, accel: 0, turn: 0, weight: 1 },
  { id: 'radish', name: 'Radish', animal: 'rabbit', a: '#f291a8', b: '#fff3d6', speed: -1, accel: 1, turn: 2, weight: 0 }
];

const GADGETS = {
  coil: { name: 'Coil', tip: 'Burst of speed' },
  oil: { name: 'Oil can', tip: 'Drop a slick behind you' },
  cork: { name: 'Cork popper', tip: 'Fires at the next kart ahead' },
  bubble: { name: 'Bubble', tip: 'Blocks one hit' },
  magnet: { name: 'Magnet', tip: 'Drags you towards the kart ahead' },
  bell: { name: 'Alarm bell', tip: 'Rattles everyone ahead' }
};

// Chance of each gadget: [when leading, when last]. Places between are blended.
const ODDS = { coil: [2, 6], oil: [5, 1], cork: [2, 4], bubble: [5, 1], magnet: [0, 4], bell: [0, 1.6] };

const LEVELS = {
  easy: { name: 'Easy', ai: 0.87, band: 0.05 },
  medium: { name: 'Medium', ai: 0.945, band: 0.05 },
  hard: { name: 'Hard', ai: 1.02, band: 0.04 }
};

const PACE = {
  breezy: { name: 'Breezy', k: 0.86 },
  brisk: { name: 'Brisk', k: 1 },
  bonkers: { name: 'Bonkers', k: 1.17 }
};

const TOP_SPEED = 43, GRAVITY = 32, WIND = [0.55, 1.25, 2.1], WIND_BOOST = [0.55, 1.0, 1.6];

class Kart {
  constructor(racer, slot, human, pace) {
    this.racer = racer;
    this.slot = slot;
    this.human = human;         // player number, or -1 for a rival
    this.auto = human < 0;
    this.vmax = TOP_SPEED * pace * (1 + racer.speed * 0.012);
    this.acc = 1.0 + racer.accel * 0.09;
    this.turn = 1.62 * (0.4 + 0.6 * pace) * (1 + racer.turn * 0.035);
    this.mass = 1 + racer.weight * 0.16;
    this.input = { steer: 0, gas: 0, brake: 0, drift: 0, item: 0 };
    this.x = this.y = this.z = this.yaw = this.speed = this.vy = 0;
    this.kx = this.kz = 0;      // knock-back velocity
    this.steer = 0;
    this.air = 0;
    this.grounded = true;
    this.drift = 0;             // -1 / 1 while sliding
    this.wind = 0;              // how far the spring is wound
    this.hopping = false;
    this.boost = 0;
    this.spin = 0;
    this.stun = 0;
    this.safe = 0;
    this.bubble = 0;
    this.magnet = 0;
    this.item = null;
    this.roll = 0;              // time left on the gadget reveal
    this.pr = { i: 0, along: 0, lat: 0, dist: 0, y: 0 };
    this.prog = 0;
    this.lap = 0;
    this.place = slot + 1;
    this.time = 0;
    this.lapTimes = [];
    this.done = false;
    this.finish = 0;
    this.offroad = false;
    this.wrong = 0;
    this.prev = { drift: 0, item: 0 };
    this.out = false;           // knocked out
    this.help = false;          // steering help
    this.trick = false;
    this.revs = 0;
    this.ai = { lane: 0, laneT: 0, wait: 2, driftT: 0, skill: 1 };
  }
}

class Race {
  constructor(course, entries, opt) {
    this.course = course;
    this.level = LEVELS[opt.level || 'medium'];
    this.laps = opt.laps || course.track.laps;
    this.rng = opt.rng || Math.random;
    this.on = opt.on || (() => {});
    this.mode = opt.mode || 'race';      // race | trial | knockout
    this.gadgets = opt.gadgets !== 'off' && this.mode !== 'trial';
    this.frantic = opt.gadgets === 'frantic';
    this.grav = GRAVITY * (course.track.grav || 1);
    this.grip = course.track.grip || 1;
    this.haz = (course.track.haz || []).map((h, n) => ({ ...h, n, i: course.idx(h.at), lat: 0, x: 0, y: 0, z: 0 }));
    this.knock = this.knockEvery = 20;
    this.t = 0;
    this.phase = 'count';
    this.count = opt.count === undefined ? 4.2 : opt.count;
    this.slicks = [];
    this.corks = [];
    this.crates = [];
    for (const at of this.gadgets ? course.track.crates : []) {
      for (let k = 0; k < 4; k++) this.crates.push({ i: course.idx(at), lat: -6.6 + 4.4 * k, off: 0, ...course.at(course.idx(at), -6.6 + 4.4 * k) });
    }
    this.karts = entries.map((e, slot) => {
      const k = new Kart(e.racer, slot, e.human, PACE[opt.pace || 'brisk'].k);
      k.help = !!e.help;
      const row = Math.floor(slot / 2), start = course.at(course.N - 4 - row * 3.2, slot % 2 ? 3.6 : -3.6);
      k.x = start.x; k.z = start.z; k.y = start.y; k.yaw = start.h;
      course.project(k.x, k.z, -1, k.pr);
      k.prog = k.pr.i - course.N;
      k.ai.skill = 1 - 0.011 * (entries.length - 1 - slot) + 0.012 * this.rng();
      k.ai.lane = (this.rng() - 0.5) * 8;
      return k;
    });
    this.moveHazards(0);
    this.rank();
  }

  // Hazards slide back and forth across the road.
  moveHazards(dt) {
    this.clock = (this.clock || 0) + dt;
    for (const h of this.haz) {
      const a = this.clock / h.period * Math.PI * 2 + h.n * 2;
      h.lat = Math.sin(a) * h.amp;
      h.vel = Math.cos(a);
      Object.assign(h, this.course.at(h.i, h.lat));
      for (const k of this.karts || []) {
        const dx = k.x - h.x, dz = k.z - h.z, d = h.r + 1.1;
        if (!k.out && dx * dx + dz * dz < d * d && k.y - h.y < 3.2) this.hit(k, 'hazard');
      }
    }
  }

  // Knockout: whoever is last when the bell goes is out.
  knockout(dt) {
    this.knock -= dt;
    if (this.knock > 0) return;
    this.knock = this.knockEvery;
    const left = this.order.filter(k => !k.out && !k.done);
    if (left.length < 2) return;
    const k = left[left.length - 1];
    k.out = true;
    k.finalPlace = left.length;
    k.finish = k.time;
    this.on('out', k);
    if (left.length === 2) {
      left[0].done = true;
      left[0].auto = true;
      left[0].finalPlace = 1;
      left[0].finish = left[0].time;
      this.on('finish', left[0], 1);
    }
  }

  step(dt) {
    this.moveHazards(dt);
    if (this.phase === 'count') {
      const was = Math.ceil(this.count);
      this.count -= dt;
      const now = Math.ceil(this.count);
      if (now !== was && now >= 1 && now <= 3) this.on('count', null, now);
      for (const k of this.karts) {
        // Hold the gas from "1" onwards (not earlier) for a flying start.
        k.revs = k.input.gas > 0.5 ? k.revs + dt : 0;
        if (k.auto) k.revs = this.rng() * 1.6;
      }
      if (this.count <= 0) {
        this.phase = 'race';
        for (const k of this.karts) {
          if (k.revs > 0.12 && k.revs < 1.1) { k.boost = 0.9; k.speed = 14; this.on('boost', k, 1); }
        }
        this.on('go');
      }
      return;
    }
    this.t += dt;
    for (const k of this.karts) {
      if (k.out) continue;
      if (k.auto) this.think(k, dt);
      this.drive(k, dt);
    }
    if (this.mode === 'knockout') this.knockout(dt);
    this.bump();
    this.items(dt);
    this.rank();
  }

  drive(k, dt) {
    const c = this.course, inp = k.input;
    const pressDrift = inp.drift && !k.prev.drift, pressItem = inp.item && !k.prev.item;
    k.prev.drift = inp.drift;
    k.prev.item = inp.item;
    for (const f of ['boost', 'safe', 'bubble', 'magnet', 'stun']) k[f] = Math.max(0, k[f] - dt);

    if (k.roll > 0) {
      k.roll -= dt;
      if (k.roll <= 0) { k.item = this.pick(k); this.on('item', k); }
    }
    if (pressItem && k.item && k.spin <= 0 && !k.done) this.use(k);

    let want = clamp(inp.steer, -1, 1);
    if (k.help && !k.auto) {
      // Steering help: a nudge towards the road ahead, stronger near the edge.
      const n = k.pr.i + Math.round(4 + k.speed * 0.13), q = c.at(n, k.pr.lat * 0.55);
      const e = wrapPi(Math.atan2(q.x - k.x, q.z - k.z) - k.yaw);
      if (Math.abs(e) < 1.6) want = clamp(want + clamp(-e * 2, -1, 1) * (0.3 + 0.4 * smooth(0.45, 1, Math.abs(k.pr.lat) / c.hw)), -1, 1);
    }
    k.steer = lerp(k.steer, want, 1 - Math.exp(-dt * (4 + 10 * this.grip)));
    k.offroad = Math.abs(k.pr.lat) > c.hw + 1.2;

    // Speed
    let top = k.vmax * (k.boostScale || 1);
    if (k.offroad && k.boost <= 0) top *= 0.52;
    if (k.stun > 0) top *= 0.6;
    if (k.boost > 0) top *= 1.34;
    if (k.magnet > 0) top *= 1.2;
    if (Math.abs(k.steer) > 0.3 && !k.drift) top *= 1 - 0.07 * Math.abs(k.steer);
    if (k.spin > 0) {
      k.spin -= dt;
      k.speed *= Math.exp(-dt * 2.6);
      if (k.spin <= 0) k.safe = 1.6;
    } else if (inp.brake > 0.5 && k.boost <= 0) {
      k.speed = k.speed > 0.5 ? Math.max(0, k.speed - 60 * dt) : Math.max(-13, k.speed - 18 * dt);
    } else if (inp.gas > 0.5 || k.boost > 0) {
      const rate = k.boost > 0 ? 4.2 : k.speed > top ? 2.4 : 0.95 * k.acc;
      k.speed += (top - k.speed) * (1 - Math.exp(-dt * rate));
    } else {
      k.speed *= Math.exp(-dt * 0.9);
    }

    // Drifting winds the spring; letting go releases it.
    if (pressDrift && k.grounded && k.spin <= 0) {
      k.vy = 5.6 * Math.sqrt(this.grav / GRAVITY);
      k.grounded = false;
      k.hopping = true;
      this.on('hop', k);
    } else if (pressDrift && !k.grounded && k.air > 0.12 && !k.hopping && !k.trick) {
      k.trick = true;
      this.on('trick', k);
    }
    if (k.grounded && !k.drift && inp.drift && k.speed > 17 && Math.abs(k.steer) > 0.22 && k.spin <= 0) {
      k.drift = k.steer > 0 ? 1 : -1;
      k.wind = 0;
    }
    if (k.drift) {
      const before = this.windLevel(k);
      const into = k.steer * k.drift;
      k.wind += dt * (0.62 + 0.55 * Math.max(0, into));
      if (this.windLevel(k) > before) this.on('wound', k, this.windLevel(k));
      if (!inp.drift || k.speed < 13 || k.spin > 0) {
        const lv = this.windLevel(k);
        if (!inp.drift && lv > 0 && k.spin <= 0) {
          k.boost = Math.max(k.boost, WIND_BOOST[lv - 1]);
          this.on('boost', k, lv);
        }
        k.drift = 0;
        k.wind = 0;
      }
    }

    // Turning
    const grip = smooth(0, 14, Math.abs(k.speed)) * (1 - 0.18 * smooth(30, 60, k.speed));
    let w = k.steer * k.turn;
    if (k.drift) w = (k.drift * 0.92 + k.steer * 0.8) * k.turn * 0.98;
    if (k.auto) w *= 1.22;
    if (!k.grounded) w *= 0.55;
    if (k.spin <= 0) k.yaw -= w * grip * (k.speed < 0 ? -1 : 1) * dt;

    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    const slip = (k.drift ? -k.drift * k.speed * 0.13 : 0) - (1 - this.grip) * w * k.speed * 0.16;
    k.x += (fx * k.speed - fz * slip + k.kx) * dt;
    k.z += (fz * k.speed + fx * slip + k.kz) * dt;
    const damp = Math.exp(-dt * 4.5);
    k.kx *= damp;
    k.kz *= damp;

    // Where are we now?
    const wasI = k.pr.i;
    c.project(k.x, k.z, k.pr.i, k.pr);
    let di = k.pr.i - wasI;
    if (di > c.N / 2) di -= c.N;
    if (di < -c.N / 2) di += c.N;
    k.prog += di;

    // Outer fence
    if (k.pr.dist > c.wall) {
      const p = c.P[k.pr.i], over = k.pr.dist - c.wall, nx = (p.x - k.x) / k.pr.dist, nz = (p.z - k.z) / k.pr.dist;
      k.x += nx * over;
      k.z += nz * over;
      const into = -(fx * nx + fz * nz) * k.speed;
      if (into > 6) {
        k.kx += nx * into * 0.5;
        k.kz += nz * into * 0.5;
        k.speed *= 0.72;
        if (into > 12) this.on('thud', k);
      }
      // Ease the nose back round so nobody gets pinned against the fence.
      const along = c.H[k.pr.i];
      k.yaw += clamp(wrapPi(along - k.yaw), -1, 1) * dt * 2.2;
      c.project(k.x, k.z, k.pr.i, k.pr);
    }

    // Height
    const g = c.ground(k.x, k.z, k.pr);
    if (k.grounded) {
      const drop = k.y - g;
      if (drop > 0.75) {
        k.grounded = false;
        k.vy = Math.max(9.2, k.speed * 0.24) * (0.5 + 0.5 * this.grav / GRAVITY);
        k.air = 0;
        this.on('jump', k);
      } else {
        k.y = g;
        k.vy = 0;
      }
    }
    if (!k.grounded) {
      k.air += dt;
      k.vy -= this.grav * dt;
      k.y += k.vy * dt;
      if (k.y <= g) {
        k.y = g;
        k.grounded = true;
        if (k.air > 0.45) this.on('land', k);
        if (k.trick) { k.boost = Math.max(k.boost, 0.9); this.on('boost', k, 2); }
        k.trick = false;
        k.hopping = false;
        k.air = 0;
      }
    }

    // Boost strips
    if (k.grounded) {
      for (const p of c.pads) {
        let s = (k.pr.i + k.pr.along - p.i) * c.ds;
        if (Math.abs(s) < p.len / 2 + 1 && Math.abs(k.pr.lat - p.lat) < p.w + 0.6) {
          if (k.boost < 0.6) this.on('boost', k, 2);
          k.boost = Math.max(k.boost, 0.9);
        }
      }
    }

    // Wrong way
    const face = Math.cos(wrapPi(c.H[k.pr.i] - k.yaw));
    k.wrong = face < -0.3 && k.speed > 4 ? k.wrong + dt : 0;

    // Laps
    if (!k.done) {
      k.time += dt;
      const lap = Math.floor(k.prog / c.N);
      if (lap > k.lap || (k.lap === 0 && lap === 0 && !k.started)) {
        if (!k.started) k.started = true;
        else {
          k.lapTimes.push(k.time - k.lapTimes.reduce((a, b) => a + b, 0));
          k.lap = lap;
          if (k.lap >= this.laps && this.mode !== 'knockout') {
            k.done = true;
            k.finish = k.time;
            k.finalPlace = this.karts.filter(o => o.done).length;
            k.auto = true;
            this.on('finish', k, k.finalPlace);
          } else this.on('lap', k, k.lap + 1);
        }
      }
    }
  }

  windLevel(k) { return k.wind > WIND[2] ? 3 : k.wind > WIND[1] ? 2 : k.wind > WIND[0] ? 1 : 0; }

  // Rivals drive through the same pedals and wheel as a player does.
  think(k, dt) {
    const c = this.course, ai = k.ai, inp = k.input;
    ai.laneT -= dt;
    if (ai.laneT <= 0) {
      ai.laneT = 1.5 + this.rng() * 3;
      ai.lane = clamp(ai.lane + (this.rng() - 0.5) * 9, -6, 6);
      // Sometimes aim for the next crate or strip.
      const ahead = this.crates.find(q => !q.off && this.gap(k.pr.i, q.i) > 6 && this.gap(k.pr.i, q.i) < 45);
      if (ahead && !k.item && this.rng() < 0.8) {
        const row = this.crates.filter(q => q.i === ahead.i && !q.off);
        ai.lane = row[Math.floor(this.rng() * row.length)].lat;
      }
    }
    let lane = ai.lane;
    for (const s of this.slicks) {
      const g = this.gap(k.pr.i, s.i);
      if (g > 2 && g < 16 && Math.abs(s.lat - k.pr.lat) < 3) lane = s.lat + (k.pr.lat > s.lat ? 5 : -5);
    }
    for (const h of this.haz) {
      const g = this.gap(k.pr.i, h.i);
      if (g > 1 && g < 24) {
        const when = this.clock + g * c.ds / Math.max(12, k.speed);
        const there = Math.sin(when / h.period * Math.PI * 2 + h.n * 2) * h.amp;
        if (Math.abs(there - lane) < h.r + 2.4) lane = there > 0 ? there - h.r - 4 : there + h.r + 4;
      }
    }
    const look = 5 + Math.abs(k.speed) * 0.16;
    const bend = c.K[(k.pr.i + Math.round(look)) % c.N];
    lane = clamp(lane + bend * 110, -c.hw + 2, c.hw - 2);
    const aim = c.at(k.pr.i + Math.round(look), lane);
    const err = wrapPi(Math.atan2(aim.x - k.x, aim.z - k.z) - k.yaw);
    inp.steer = clamp(-err * 2.6, -1, 1);
    inp.gas = 1;
    inp.brake = Math.abs(err) > 1.2 && k.speed > 24 ? 1 : 0;

    // Hold a slide through long corners.
    const tight = Math.abs(bend) > 0.022;
    if (!inp.drift && tight && ai.driftT <= 0 && k.speed > 30 && Math.abs(inp.steer) > 0.45) { inp.drift = 1; ai.driftT = 0.8 + this.rng() * 1.1; }
    if (inp.drift) {
      ai.driftT -= dt;
      if (ai.driftT <= 0 || (k.drift && inp.steer * k.drift < -0.75)) { inp.drift = 0; ai.driftT = 1.2 + this.rng() * 2.5; }
    } else ai.driftT -= dt;

    // Keep the pack loosely together around the leading player.
    const lead = this.karts.filter(o => o.human >= 0 && !o.done && !o.out).sort((a, b) => b.prog - a.prog)[0];
    let s = this.level.ai * ai.skill;
    if (lead) s *= 1 - clamp((k.prog - lead.prog) / 160, -1, 1) * this.level.band;
    k.boostScale = k.done ? 0.8 : s;

    ai.wait -= dt;
    inp.item = 0;
    if (k.item && ai.wait <= 0) {
      const ahead = this.karts.find(o => o.place === k.place - 1), g = ahead ? ahead.prog - k.prog : 999;
      const behind = this.karts.find(o => o.place === k.place + 1), b = behind ? k.prog - behind.prog : 999;
      const ok = { coil: Math.abs(bend) < 0.015, oil: b < 25, cork: g < 45, bubble: true, magnet: g < 70, bell: true }[k.item];
      if (ok || ai.wait < -9) { inp.item = 1; ai.wait = 2 + this.rng() * 3; }
    }
    if (!k.item) ai.wait = Math.max(ai.wait, 0.8 + this.rng() * 2.5);
  }

  gap(i, j) { return ((j - i) % this.course.N + this.course.N) % this.course.N; }

  pick(k) {
    const f = Math.min(1, (k.place - 1) / Math.max(1, this.karts.length - 1) + (this.frantic ? 0.4 : 0));
    const w = Object.entries(ODDS).map(([n, [a, b]]) => [n, lerp(a, b, f)]);
    let r = this.rng() * w.reduce((s, e) => s + e[1], 0);
    for (const [n, v] of w) { r -= v; if (r <= 0) return n; }
    return 'coil';
  }

  use(k) {
    const it = k.item, c = this.course;
    k.item = null;
    this.on('use', k, it);
    if (it === 'coil') { k.boost = 1.5; }
    if (it === 'bubble') { k.bubble = 9; }
    if (it === 'magnet') {
      k.magnet = 4;
      k.magnetOn = this.karts.find(o => o.place === k.place - 1) || null;
    }
    if (it === 'oil') {
      const x = k.x - Math.sin(k.yaw) * 4, z = k.z - Math.cos(k.yaw) * 4, pr = c.project(x, z, k.pr.i, {});
      this.slicks.push({ x, z, y: c.ground(x, z, pr), i: pr.i, lat: pr.lat, owner: k, age: 0 });
      if (this.slicks.length > 14) this.slicks.shift();
    }
    if (it === 'cork') {
      this.corks.push({ x: k.x, z: k.z, y: k.y + 0.8, s: k.pr.i + k.pr.along + 2, lat: k.pr.lat, owner: k, age: 0, target: this.karts.find(o => o.place === k.place - 1) || null });
    }
    if (it === 'bell') {
      for (const o of this.karts) if (o.prog > k.prog && o !== k) this.hit(o, 'bell');
    }
  }

  hit(k, how) {
    if (k.safe > 0 || k.spin > 0 || k.done || k.out) return false;
    if (k.bubble > 0) { k.bubble = 0; k.safe = 0.8; this.on('pop', k); return false; }
    if (how === 'bell') { k.stun = 2.6; k.vy = 6; k.grounded = false; k.hopping = true; }
    else k.spin = how === 'oil' ? 0.95 : 1.25;
    k.drift = 0;
    k.wind = 0;
    k.boost = 0;
    this.on('hit', k, how);
    return true;
  }

  items(dt) {
    const c = this.course;
    for (const q of this.crates) {
      if (q.off > 0) { q.off -= dt; continue; }
      for (const k of this.karts) {
        if (k.out) continue;
        const dx = k.x - q.x, dz = k.z - q.z;
        if (dx * dx + dz * dz < 5.8 && k.y - q.y < 3.5) {
          q.off = this.frantic ? 1.5 : 4;
          this.on('crate', k, q);
          if (!k.item && k.roll <= 0 && !k.done) k.roll = this.frantic ? 0.4 : 1.1;
          break;
        }
      }
    }
    for (const s of this.slicks) {
      s.age += dt;
      for (const k of this.karts) {
        if (k.out || (k === s.owner && s.age < 1.2)) continue;
        const dx = k.x - s.x, dz = k.z - s.z;
        if (k.grounded && dx * dx + dz * dz < 4.4) { this.hit(k, 'oil'); s.age = 999; break; }
      }
    }
    this.slicks = this.slicks.filter(s => s.age < 40);
    for (const q of this.corks) {
      q.age += dt;
      q.s += 74 * dt / c.ds;
      const t = q.target;
      if (t && !t.done) {
        const g = this.gap(Math.floor(q.s) % c.N, t.pr.i);
        if (g < 30 || g > c.N - 4) q.lat += clamp(t.pr.lat - q.lat, -1, 1) * Math.min(1, 16 * dt);
      } else q.lat *= Math.exp(-dt);
      q.lat = clamp(q.lat, -c.hw, c.hw);
      const a = c.at(q.s, q.lat);
      q.x = a.x; q.z = a.z; q.y = a.y + 0.9; q.yaw = a.h;
      for (const k of this.karts) {
        if (k === q.owner || k.out) continue;
        const dx = k.x - q.x, dz = k.z - q.z;
        if (dx * dx + dz * dz < 6 && k.y - a.y < 2.5) { this.hit(k, 'cork'); q.age = 999; break; }
      }
      if (q.age > 6 && q.age < 900) this.on('fizzle', q.owner, q);
    }
    this.corks = this.corks.filter(q => q.age < 6);
    for (const k of this.karts) {
      if (k.magnet > 0 && k.magnetOn) {
        k.magnetOn.stun = Math.max(k.magnetOn.stun, k.magnetOn.done ? 0 : 0.05);
        if (k.magnetOn.prog - k.prog < 2) k.magnet = 0;
      }
    }
  }

  bump() {
    const ks = this.karts;
    for (let i = 0; i < ks.length; i++) {
      for (let j = i + 1; j < ks.length; j++) {
        const a = ks[i], b = ks[j], dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (a.out || b.out || d2 > 6.6 || d2 < 1e-6 || Math.abs(a.y - b.y) > 2) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, over = 2.57 - d, m = a.mass + b.mass;
        a.x -= nx * over * b.mass / m;
        a.z -= nz * over * b.mass / m;
        b.x += nx * over * a.mass / m;
        b.z += nz * over * a.mass / m;
        const push = 5 + 0.12 * Math.abs(a.speed - b.speed);
        a.kx -= nx * push * b.mass / m; a.kz -= nz * push * b.mass / m;
        b.kx += nx * push * a.mass / m; b.kz += nz * push * a.mass / m;
        if (a.human >= 0 || b.human >= 0) this.on('bump', a.human >= 0 ? a : b);
      }
    }
  }

  rank() {
    const s = this.karts.slice().sort((a, b) => a.out && b.out ? a.finalPlace - b.finalPlace : a.out ? 1 : b.out ? -1
      : a.done && b.done ? a.finalPlace - b.finalPlace : a.done ? -1 : b.done ? 1
      : (b.prog + b.pr.along) - (a.prog + a.pr.along));
    s.forEach((k, i) => { k.place = i + 1; });
    this.order = s;
  }
}
