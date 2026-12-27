// The picture behind the menus: an archer practising on the range, everybody in a line, or the winner.
import { E, v, clamp, lerp, damp, rnd } from './core.js';
import { Human, hasBody } from './human.js';
import { Archer, Flight, Mark, butt, solve } from './bow.js';
import { Places, flag } from './places.js';
import { Snd } from './audio.js';

const FIELD = 16;                       // metres to the targets
const VIEW = {                          // camera, what it looks at, lens, how far the picture is pushed sideways
  title: [v(2.5, 1.5, 3.5), v(-.55, 1.25, -1.6), 40, -.085],
  games: [v(2.5, 1.5, 3.5), v(-.55, 1.25, -1.6), 40, -.085],
  setup: [v(2.1, 1.4, 3.3), v(-.1, 1.12, -.9), 40, -.05],
  card: [v(2.1, 1.4, 3.3), v(-.1, 1.12, -.9), 40, -.24],
  win: [v(1.5, 1.4, 3.6), v(0, 1.1, 0), 36, -.24]
};

export const Stage = {
  kind: '', on: false, off: 0,

  // Clear the field and build the range again. An archer only appears once their body has loaded.
  field(input) {
    this.input = input;
    this.hero?.dispose(); this.hero = null; this.line = null;
    input.read = null; input.pair(false);
    E.newScene(); E.cam.off = 0;
    const land = Places.arena({ dist: FIELD }), hs = [];
    flag.wind = v(1.2, 0, 0);
    this.g = { marks: [], windV: null, ground: land.h, hs, human: o => { const h = new Human(o); E.add(h.root); hs.push(h); return h; }, struck: () => Snd.thunk(.25), missed: () => { } };
    const b = butt(.61);
    b.position.set(-2.2, 0, -FIELD); E.add(b);
    for (const x of [-7, 3.4]) { const q = butt(.61); q.position.set(x, 0, -FIELD); E.add(q); }
    this.g.marks.push(new Mark(b.userData.top, 'disc', { r: .65, depth: .13 }));
    this.on = true; this.air = []; this.t = 2.2; this.shotAt = -1;
    E.onUpdate(dt => this.step(dt));
  },

  view(kind, cut) {
    const [p, l, f, o] = VIEW[kind];
    this.kind = kind; this.shift = innerWidth > 900 ? o : 0;
    cut ? E.cam.cut(p, l, f) : E.cam.to(p, l, 3, f);
  },

  // one archer: shooting now and then, or celebrating
  solo(kind, input, who, kit, left) {
    const key = [who, kit[0], left].join();
    const fresh = !this.on || this.line || !this.hero || this.key !== key || kind === 'win' || this.kind === 'win';
    if (fresh) { this.field(input); this.key = key; this.hero = new Archer(this.g, { who, kit, left, x: 0, z: 0, style: 'recurve' }); }
    this.view(kind, fresh);
  },

  // everybody, facing you. L: [{who, kit, left}]
  crew(input, L) {
    if (!this.on || !this.line) { this.field(input); this.line = []; }
    const n = L.length, a = innerWidth / innerHeight, H = Math.max(3.25, n * .98 / a), W = H * a, fov = 24, z = H / 2 / Math.tan(fov * Math.PI / 360);
    this.kind = 'crew'; this.shift = 0;
    const cam = [v(0, 1.35, z), v(0, .72, 0), fov];
    if (this.many !== n) { E.cam.cut(...cam); this.many = n; }
    L.forEach((p, i) => {
      const key = [p.who, p.kit[0], p.left].join(), old = this.line[i], x = ((i + .5) / n - .5) * W * .95;
      if (old && old.key === key) { old.A.h.root.position.x = x; return; }
      if (!hasBody(p.who)) return;
      old?.gone();
      const A = new Archer(this.g, { who: p.who, kit: p.kit, left: p.left, x, z: 0, style: 'recurve' });
      A.lookAt = E.cam.c.position; A.h.root.rotation.y = A.turnTo;
      this.line[i] = { key, A, gone: () => { A.dispose(); A.h.dispose(); this.g.hs.splice(this.g.hs.indexOf(A.h), 1); } };
    });
    while (this.line.length > n) this.line.pop()?.gone();
  },
  cheer(i) { const q = this.line?.[i]; if (q && !q.A.h.act) { q.A.bow.g.visible = false; q.A.h.play('happy', { to: 1.7 }); } },

  step(dt) {
    this.t += dt;
    if (this.line) {
      for (const q of this.line) if (q) q.A.update(dt, 0, 0);
      for (const h of this.g.hs) h.update(dt);
      for (const q of this.line) if (q && !q.A.h.act) { q.A.bow.g.visible = true; q.A.late(); q.A.h.apply(dt); q.A.bow.update(dt, 0); }
      return;
    }
    const A = this.hero, I = this.input, win = this.kind === 'win';
    if (!A) return;
    const T = win ? 0 : this.t % 7, live = I.mode === 'camera' && I.liveOK && I.tracked;
    const up = T > 1 && T < 4.6 ? 1 : 0, pull = T > 1.5 && T < 3.7 ? clamp((T - 1.5) / .9) : 0, aim = v(-2.2, 1.3, -FIELD);
    if (win && !A.h.act) A.h.play('happy', { to: 4.4 });
    const from = A.h.pos(A.side === 'L' ? 'LeftArm' : 'RightArm');
    A.lookAt = up ? aim : live ? null : E.cam.c.position;
    A.update(dt, up, pull, solve(from, aim, 40).v.normalize());
    // between shots the archer copies you
    A.h.live = live ? I.live : null; A.h.upperOnly = true;
    A.h.liveW += ((live && !up && !A.h.act ? .8 : 0) - A.h.liveW) * damp(8, dt);
    for (const h of this.g.hs) h.update(dt);
    A.bow.g.visible = !A.h.act;
    if (!A.h.act) { A.late(); A.h.apply(dt); A.bow.update(dt, pull); }
    const n = Math.floor(this.t / 7);
    if (this.shotAt !== n && T > 3.7 && T < 4.2) {
      this.shotAt = n;
      const q = aim.clone().add(v(rnd(-.22, .22), rnd(-.22, .22), 0)), c = A.o.kit[1], F = new Flight(this.g, A.mouth, solve(A.mouth, q, 40).v, { color: c === '#f1efe6' ? '#e2362b' : c });
      F.by = {}; this.air.push(F); A.shoot();
      if (this.air.length > 7) this.air.shift().dispose();
    }
    for (const f of this.air) f.update(dt);
  },

  // Slide the picture so the archer stands clear of the panels.
  slide(playing) {
    const c = E.cam.c, o = playing ? 0 : this.shift || 0;
    this.off = playing ? 0 : lerp(this.off, o, .12);
    if (Math.abs(this.off) > .002) c.setViewOffset(innerWidth, innerHeight, this.off * innerWidth, 0, innerWidth, innerHeight);
    else if (c.view?.enabled) c.clearViewOffset();
  }
};
