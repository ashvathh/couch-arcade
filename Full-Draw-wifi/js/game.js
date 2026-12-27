// Base class shared by every sport.
import { E, THREE, v, clamp, lerp, damp, rnd } from './core.js';
import { Human } from './human.js';
import { Snd } from './audio.js';
export { Snd };
export const FOES = ['kofi', 'mateo', 'ren', 'lars', 'zuri', 'elin', 'hana', 'arjun', 'maya'];
export class Game {
  constructor(c, o = {}) { if (o.crew) c = { ...c, input: c.input, ui: c.ui, snd: c.snd, done: c.done, say: c.say, moment: c.moment, who: o.crew[0].who, kit: o.crew[0].kit }; this.c = c; this.in = c.input; this.ui = c.ui; this.o = o; this.t = 0; this.hs = []; this.state = ''; this.st = 0; this.offs = []; this.liveK = 1; this.kcal = 0; this.world = c.world; this.skill = { easy: .35, medium: .6, hard: .85 }[o.level] ?? .6; this.ease = { easy: 1.45, medium: 1.12, hard: .85 }[o.level] ?? 1.1; }
  get cam() { return E.cam; } get isCam() { return this.in.mode === 'camera'; }
  human(o) { const h = new Human(o); E.add(h.root); this.hs.push(h); return h; }
  // ---- two players face to face: each has a game of their own, and `link` is the other one
  get grip() { return this.isCam && this.in.handed === 'L' ? 'L' : 'R'; }
  // a camera or phone swing that this racket should answer to
  mine(d) { return d.keys || d.phone || !this.isCam || d.hand === this.grip; }
  get duo() { return this.c.rival; } get my() { return this.duo ? this.c.name : 'You'; }
  tell(fn) { const o = this.link; if (o) E.inside(o.world, () => fn(o)); }
  ways(l) { return l === 'good' ? 'bad' : l === 'bad' ? 'good' : l; }
  you(kit, o = {}) { const h = this.human({ who: this.c.who, kit, ...o }); this.me = h; h.upperOnly = !!o.upper; return h; }
  // several people taking turns: each has an athlete of their own, and one is on at a time
  bench(kit, o = {}, dress) { const C = this.o.crew; if (!C) return; const m = this.me; this.crew = C.map((c, i) => { if (!i) return m; const h = this.human({ who: c.who, kit: kit(c.kit), ...o }); h.upperOnly = m.upperOnly; h.root.position.copy(m.root.position); h.root.rotation.copy(m.root.rotation); h.base = m.base; h.root.visible = false; dress?.(h, c); return h; }); }
  sendOn(i) { const h = this.crew?.[i], o = this.me; if (!h || h === o) return; h.root.position.copy(o.root.position); h.root.rotation.copy(o.root.rotation); this.take(h); o.root.visible = false; h.root.visible = true; h.base = o.base; }
  drop(h) { h.dispose(); this.hs = this.hs.filter(x => x !== h); }
  foe(i = 0) { const l = FOES.filter(x => x !== this.c.who && x !== this.duo?.who); return l[(i + (this.o.seed || 0)) % l.length]; }
  on(ev, fn) { this.offs.push(this.in.on(ev, d => { if (!this.paused && !this.over && !(this.duo && !this.link)) E.inside(this.world, () => fn(d)); })); }
  to(s) { this.in?.rec?.mark?.('to', { s }); this.state = s; this.st = 0; this['in_' + s]?.(); }
  // My athlete's move: with the camera on you are already doing it, so only the contact matters.
  act(name, o = {}) { const m = this.me; if (this.isCam && this.in.tracked && !o.force) { o.onHit?.(m); return; } return m.play(name, o); }
  call(...a) { this.ui.call(...a); } hint(cam, keys) { this.ui.hint(this.isCam || this.in.phone && !this.duo ? cam : keys ?? cam); }
  cheer(k = 1) { E.crowd?.cheer(k); Snd.cheer(k); }
  step(dt) {
    this.t += dt; this.st += dt; const m = this.me; if (m) { const live = this.isCam && this.in.liveOK && this.in.tracked && !m.act; m.live = this.isCam && this.in.liveOK ? this.in.live : null; m.liveW += ((live ? this.liveK : 0) - m.liveW) * damp(live ? 9 : 14, dt); }
    this['up_' + this.state]?.(dt); this.update?.(dt); if (!this.o.demo) for (const h of this.hs) h.update(dt); else for (const h of this.hs) h.update(dt);
  }
  // hand control to another athlete on my side
  take(h) { const o = this.me; if (o === h) return; if (o) { o.live = null; o.liveW = 0; o.look = null; o.ik = {}; o.crossfade(.25); } h.liveW = 0; h.stop(.2); this.me = h; }
  // pointer position on a vertical plane (mouse play)
  onPlane(z) { const p = this.in.pointer, a = v(p.x * 2 - 1, 1 - p.y * 2, .5).unproject(E.cam.c), c = E.cam.c.position, d = a.sub(c); return v().copy(c).addScaledVector(d, (z - c.z) / d.z); }
  reachMouse(z, w = 1) { const m = this.me; if (this.isCam && this.in.tracked) { m.ik = {}; return; } const p = this.onPlane(z); this.mp = p; for (const s of ['L', 'R']) { const k = m.ik[s] ||= { p: p.clone(), w }; k.w = w; k.p.lerp(v(p.x + (s === 'R' ? 1 : -1) * .09 * (Math.cos(m.root.rotation.y) < 0 ? 1 : -1), Math.max(.15, p.y), p.z), .35); } }
  // body parts that can touch a ball: [point, radius]
  touch(m = this.me) { const o = []; for (const [b, r] of [['LeftForeArm', .10], ['RightForeArm', .10], ['Head', .17], ['Spine2', .24], ['Spine', .22], ['LeftLeg', .13], ['RightLeg', .13], ['LeftFoot', .13], ['RightFoot', .13], ['LeftUpLeg', .14], ['RightUpLeg', .14]]) o.push([m.pos(b), r, b]); o.push([m.hand('L'), .15, 'L'], [m.hand('R'), .15, 'R']); return o; }
  clock(dt, onEnd) { this.time -= dt; const s = Math.ceil(this.time); if (s !== this.lt) { this.lt = s; this.board?.(); if (s <= 3 && s > 0) Snd.count(); } if (this.time <= 0 && !this.over) onEnd(); }
  finish(r, delay = 1.6) { if (this.over) return; this.over = true; E.after(delay, () => this.c.done(r)); }
  dispose() { this.offs.forEach(f => f()); this.hs.forEach(h => h.dispose()); this.onDispose?.(); }
}
// ballistic helper: velocity to travel from a to b in time T under gravity g
export const lob = (a, b, T, g = 9.81) => v((b.x - a.x) / T, (b.y - a.y) / T + .5 * g * T, (b.z - a.z) / T);
export const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export class Ring { // shrinking timing ring at the contact point
  constructor(r = .35) { this.r = r; this.a = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); this.b = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffca3a', transparent: true, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); this.a.renderOrder = this.b.renderOrder = 30; this.a.visible = this.b.visible = false; E.add(this.a, this.b); }
  show(p, dt, win = .2) { const k = clamp(dt / .9, 0, 1.6), on = dt < 1.1 && dt > -win; this.a.visible = this.b.visible = on; if (!on) return; const ok = Math.abs(dt) < win; for (const m of [this.a, this.b]) { m.position.copy(p); m.quaternion.copy(E.cam.c.quaternion); } this.a.scale.setScalar(this.r * (1 + k * 2.2)); this.a.material.opacity = clamp(1.1 - k) * .9; this.b.scale.setScalar(this.r); this.b.material.color.set(ok ? '#6be04f' : '#ffca3a'); this.b.material.opacity = ok ? 1 : .6; }
  hide() { this.a.visible = this.b.visible = false; }
}
