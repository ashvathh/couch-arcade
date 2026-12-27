// The part every mode shares: people and their bows, aiming, the camera, arrows in flight and what they strike.
import { E, THREE, v, clamp, lerp, damp, rnd, smooth, ease } from './core.js';
import { Game, Snd } from './game.js';
import { Archer, Flight, Mark, solve, G, ALEN } from './bow.js';
import { Ctl } from './aim.js';
import { Places, flag } from './places.js';
import { PACE } from './catalog.js';
export { Snd, Mark };
const PI = Math.PI, UP = v(0, 1, 0), T = v();
export const TEAM = ['#e2362b', '#2f9fd8', '#ffd21f', '#3fae5a', '#b65fd0', '#ff8f2b', '#f4f3ee', '#23262f'];

// The sight: a ring that closes as the bow is drawn. One for each person who is shooting.
class Sight {
  constructor(color) { const e = this.e = document.createElement('div'); e.className = 'sight'; e.style.setProperty('--c', color || '#ffd21f'); e.innerHTML = '<svg viewBox="-60 -60 120 120"><circle class="t" r="39" pathLength="245"/><circle class="o" r="34"/><circle class="p" r="34"/><circle class="d" r="3.2"/><path class="x" d="M0-54V-40M0 54V40M-54 0H-40M54 0H40"/></svg><b></b><ul></ul>'; document.querySelector('#hud').append(e); this.pr = e.querySelector('.p'); this.tm = e.querySelector('.t'); this.lb = e.querySelector('b'); this.ul = e.querySelector('ul'); }
  set(p, pull, full, on, label = '') { const e = this.e; e.style.opacity = on ? 1 : 0; e.classList.remove('lens'); if (!on) return; const q = T.copy(p).project(E.cam.c); if (q.z > 1) { e.style.opacity = 0; return; } e.style.transform = `translate(${(q.x * .5 + .5) * innerWidth}px,${(.5 - q.y * .5) * innerHeight}px)`; const s = lerp(1.35, .82, pull); e.firstElementChild.style.transform = `scale(${s})`; this.pr.style.strokeDashoffset = 214 * (1 - pull); e.classList.toggle('full', full); if (this.lt !== label) this.lb.textContent = this.lt = label; }
  glass(on, pull, full, g) { const e = this.e; e.classList.toggle('lens', !!on); if (!on) { e.style.opacity = 0; return; } e.style.opacity = 1; const h = innerHeight / 2; e.style.transform = `translate(${(g.x * .5 + .5) * innerWidth}px,${(1 - g.y) * h}px)`; e.firstElementChild.style.transform = `scale(${g.R * h / 34})`; this.pr.style.strokeDashoffset = 214 * (1 - pull); e.classList.toggle('full', full); if (this.lt) this.lb.textContent = this.lt = ''; }
  // what is left of the time for this arrow, 1 to 0, as a second ring
  time(k, low) { this.tm.style.opacity = k > 0 ? 1 : 0; this.tm.style.strokeDashoffset = 245 * (1 - k); this.tm.classList.toggle('low', !!low); }
  // marks below the ring for longer shots: [[metres, pixels]]
  ladder(L) { const k = L.map(q => q[0] + ':' + Math.round(q[1])).join(); if (k === this.lk) return; this.lk = k; this.ul.innerHTML = L.map(([d, y]) => `<li style="top:${y}px">${d}</li>`).join(''); }
  remove() { this.e.remove(); }
}

// The glass on the bow: a magnified round view of what the sight is on, for far targets.
class Lens {
  constructor() { this.rt = new THREE.WebGLRenderTarget(640, 640, { samples: 4, type: THREE.HalfFloatType }); this.c = new THREE.PerspectiveCamera(6, 1, 1.4, 700); this.s = new THREE.Scene(); this.o = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1); this.m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: this.rt.texture }, a: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float a;void main(){vec2 q=u*2.-1.;float r=length(q);if(r>1.)discard;vec3 c=texture2D(t,.5+q*.5*(.94+.06*r*r)).rgb;c*=1.-.35*smoothstep(.80,1.,r);c+=vec3(.05,.07,.09)*smoothstep(.5,1.,q.y-q.x*.3);gl_FragColor=vec4(c,a*smoothstep(1.,.985,r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); this.s.add(this.q); this.k = 0; }
  draw(r, eye, look, fov, cx, cy, R) { const a = innerWidth / innerHeight; this.c.fov = fov; this.c.updateProjectionMatrix(); this.c.position.copy(eye); this.c.lookAt(look); const u = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(E.s, this.c); r.setRenderTarget(null); this.q.scale.set(R / a, R, 1); this.q.position.set(cx, cy, 0); this.m.uniforms.a.value = this.k; const ac = r.autoClear; r.autoClear = false; r.render(this.s, this.o); r.autoClear = ac; r.shadowMap.autoUpdate = u; }
  dispose() { this.rt.dispose(); this.m.dispose(); }
}

export class Shoot extends Game {
  constructor(c, o) { super(c, o); this.marks = []; this.air = []; this.P = []; this.i = 0; this.windV = null; this.pts = 0; this.shots = 0; this.hits = 0; this.lv = { easy: 0, medium: 1, hard: 2 }[o.level] ?? 1; this.assist = [.55, .30, .08][this.lv]; this.lead = [1, .92, .78][this.lv]; this.shake = [.35, .8, 1.5][this.lv]; this.V = 58; this.view = { fov: 46, zoom: 34, follow: .62, back: 1 }; this.span = { x: 20, y: 11 }; this.tilt = 0; this.sightAt = 0; this.chase = false; this.fires = true; }
  get me1() { return this.P[this.i]; }
  // ---------------------------------------------------------------- setting up
  place(name, o) { this.land = Places[name](o); this.dirt = this.land.dirt; this.wet = this.land.wet; flag.wind = v(); return this.land; }
  ground(x, z) { return this.land ? this.land.h(x, z) : 0; }
  // people: this.o.crew = [{name, who, kit, bow:'L'|'R', color, seat}]
  people(o = {}) {
    const C = this.o.crew?.length ? this.o.crew : [{ name: 'You', who: this.c.who, kit: this.c.kit, bow: this.c.bow?.() || 'L', seat: 0 }]; const two = this.two = !!(this.o.together && C.length > 1); this.in.pair?.(two);
    this.P = C.map((q, i) => { const inp = two && i === 1 ? this.in.mate : this.in, x = (o.x ?? 0) + (two ? (i ? .95 : -.95) : 0); const A = new Archer(this, { who: q.who, name: '', kit: q.kit, left: q.bow === 'R', x, y: o.y || 0, z: o.z || 0, style: o.style || 'recurve', color: o.color, fire: o.fire }); const p = { ...q, i, A, inp, color: q.color || TEAM[i % 8], pts: 0, look: v(0, 1.2, -20), aim: v(0, 0, -1), sight: new Sight(two ? q.color || TEAM[i % 8] : '#ffd21f'), n: 0, hit: 0, streak: 0, tired: 0 }; if (!two && i) A.h.root.visible = A.bow.g.visible = false; if (two) p.sight.e.classList.add('duo'); return p; });
    const mk = p => { const c = new Ctl(p.inp, { bow: p.bow || 'L', reload: this.reload ?? .55, phone: () => this.c.link?.count ? 1 : 0, button: () => this.c.opt?.('button') || 'tap', draw: () => this.c.opt?.('draw') || 'arms' }); c.sense = this.c.opt?.('sense') || 1; const z = this.c.zero?.(p); if (z) c.r.zero = { ...z }; c.onFire = q => this.fire(p.live || p, q); c.onFull = () => { Snd.tick2(.5); this.c.buzz?.(this.seatOf(p), 'full'); }; c.onEarly = () => { if (!this.two && this.t - (this.early || -9) > 2 && c.on) { this.early = this.t; this.ui.call('', this.isCam ? 'Raise both hands and pull back first' : 'Pull back first', '', .9); } }; return c; };
    if (two) this.P.forEach(p => { p.c = mk(p); }); else { const c = mk(this.P[0]); this.P.forEach(p => { p.c = c; }); this.c1 = c; } this.turn(0, true); return this.P;
  }
  seatOf(p) { return this.two ? p.i : (this.c.link?.list.some(q => q.seat === p.i) ? p.i : 0); }
  // hand the bow to somebody else
  turn(i, first) { if (this.two) return; const o = this.P[this.i], p = this.P[i]; this.i = i; if (!first && o !== p) { this.swap = !this.isCam && !p.cpu && !o.cpu; o.A.h.root.visible = o.A.bow.g.visible = false; } p.A.h.root.visible = p.A.bow.g.visible = true; const c = p.c; if (c) { if (p.bow && c.bow !== p.bow) c.bow = p.bow; const z = this.c.zero?.(p); if (z) c.r.zero = { ...z }; c.onFire = q => this.fire(p, q); } this.me = p.A.h; }
  arm(on) { for (const p of this.P) p.c.on = on; this.startClock(on); }

  // ---------------------------------------------------------------- the shot clock
  // It counts only while you may shoot and the camera sees you. paced: 1 = a time for each arrow, 2 = for each task, however many arrows that takes.
  get limit() { return this.paced ? Math.round(PACE[['easy', 'medium', 'hard'][this.lv]] * ({ relaxed: 1.5, off: 0 }[this.c.opt?.('clock')] ?? 1)) : 0; }
  startClock(on) {
    const n = this.limit;
    if (!n) return;
    this.dial ||= this.makeDial();
    this.clkOf = n; this.clk = on ? n + (this.swap ? 5 : 0) : 0;            // five more to swap seats at the mouse
    if (on) { this.swap = 0; this.c.rec?.mark?.('arm', { s: n, w: +(this.windS || 0).toFixed(2) }); }
    this.sec = 0;
    this.drawClock();
  }
  makeDial() {
    const e = document.createElement('div');
    e.className = 'shotclock';
    e.innerHTML = '<svg viewBox="-50 -50 100 100"><circle r="43"/><circle class="k" r="43"/></svg><b></b>';
    document.querySelector('#hud').append(e);
    return { e, k: e.querySelector('.k'), b: e.querySelector('b') };
  }
  drawClock() {
    const d = this.dial, on = this.clk > 0, n = Math.ceil(on ? this.clk : this.clkOf), low = on && this.clk <= 5, k = on ? Math.min(1, this.clk / this.clkOf) : 1;
    d.e.classList.toggle('on', on); d.e.classList.toggle('low', low);
    d.k.style.strokeDashoffset = 270.2 * (1 - k);
    if (d.b.textContent !== String(n)) d.b.textContent = n;
    for (const p of this.P) p.sight.time(on ? k : 0, low);
  }
  runClock(dt) {
    if (!(this.clk > 0) || this.over) return;
    const p = this.me1;
    if (!p.c.on || this.isCam && !p.inp.tracked) return;
    this.clk -= dt;
    const n = Math.ceil(this.clk);
    if (n !== this.sec) { this.sec = n; if (n > 0 && n <= 5) { n > 3 ? Snd.tick2(1) : Snd.count(); if (n <= 3) this.c.buzz?.(this.seatOf(p), 'tick'); } }
    if (this.clk <= 0) { this.clk = 0; this.c.rec?.mark?.('late'); this.timeUp(p); }
    this.drawClock();
  }
  // Out of time: that arrow is lost, and the game goes on as after a miss.
  timeUp(p) {
    this.arm(false);
    p.n++; this.shots++;
    Snd.bad(); this.c.say?.('Time');
    this.missed({ by: p, late: 1 }, null);
    if (this.chase) E.after(1.3, () => { if (!this.over) this.back?.(); });
  }

  // ---------------------------------------------------------------- the wind
  // One metre a second carries an arrow half a ring by the time it lands, so it matters as much near as far.
  blow(s, D, ring, tip = '') {
    const t = D / this.V, a = Math.abs(s), side = s > 0 ? 'left' : 'right';
    this.windS = s; this.windV = v(s * ring / (t * t), 0, 0); flag.wind = v(s * .7, 0, 0);
    this.ui.side(a < .1 ? '' : `<div class="box wind"><i style="transform:rotate(${s > 0 ? 90 : -90}deg) scale(${Math.min(1.15, .75 + a / 14)})"></i><div>${a.toFixed(1)} m/s${this.lv || tip === null ? '' : `<small>${tip || `Aim a little ${side}`}</small>`}</div></div>`);
  }
  breeze(k = 1) { const [a, b] = [[1, 2.6], [2.4, 5.4], [4, 8]][this.lv]; return rnd(a, b) * k * (Math.random() < .5 ? -1 : 1); }
  mark(obj, kind, o) { const m = new Mark(obj, kind, o); this.marks.push(m); return m; } unmark(m) { const i = this.marks.indexOf(m); if (i >= 0) this.marks.splice(i, 1); }

  // ---------------------------------------------------------------- pointing
  eye(p) { const r = p.A.h.root.position; return v(r.x, r.y + 1.62 * p.A.h.scale, r.z); }
  dirOf(p, ax, ay) { const yaw = -(ax * this.span.x) * PI / 180, pit = (this.tilt + ay * this.span.y) * PI / 180; return v(-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)); }
  // what does this line of sight meet first?
  see(o, d, far = 260) { const b = T.copy(o).addScaledVector(d, far).clone(); let best = 2, M = null; for (const m of this.marks) { if (m.ghost) continue; const t = m.test(o, b); if (t >= 0 && t < best) { best = t; M = m; } } let D = best * far; if (!M) { D = far; const s = v(); for (let r = 3; r < far; r += r < 60 ? .7 : 2.5) { s.copy(o).addScaledVector(d, r); if (s.y < this.ground(s.x, s.z)) { D = r; break; } } } return { M, D, p: o.clone().addScaledVector(d, D) }; }
  // the point the sight is laid on, with a helping hand on the easier levels
  target(p, ax, ay, help = true) {
    const o = this.eye(p), d = this.dirOf(p, ax, ay); let s = this.see(o, d); if (help && this.assist) { let bm = null, bk = 1; for (const m of this.marks) { if (!m.on || m.ghost || m.avoid) continue; const c = m.center(), q = c.clone().sub(o), L = q.length(), rad = Math.max(m.r || 0, Math.min(m.w, m.h) * (m.kind === 'plate' || m.kind === 'box' ? 1 : 0)), sp = Math.min(8, m.vel?.length() || 0), off = d.angleTo(q) * L, k = off / (rad * 1.5 + (.06 + sp * .05) * [2, 1.3, .6][this.lv] + L * .003); if (k < bk) { bk = k; bm = { m, c, q, L, sp }; } } if (bm) { const w = Math.max(this.assist, bm.sp > 1.2 ? [.92, .75, .4][this.lv] : 0) * (1 - bk * bk * .6), n = d.clone().lerp(bm.q.normalize(), w).normalize(); const s2 = this.see(o, n); s = s2.M || !s.M ? { ...s2, M: s2.M || bm.m, D: s2.M ? s2.D : bm.L } : s; if (!s2.M) s.p = o.clone().addScaledVector(n, bm.L); d.copy(n); } }
    s.d = d; s.o = o; return s;
  }
  speed(pull) { return this.V * lerp(.42, 1, pull); }
  fire(p, q) {
    if (this.over || this.paused || !this.fires || this.can && !this.can(p)) return; const s = this.target(p, q.x, q.y), from = p.A.mouth, V = this.speed(q.pull); let P = s.p; if (this.sightAt) P = s.o.clone().addScaledVector(s.d, this.sightAt); else if (s.M && this.lead) { const t = from.distanceTo(P) / V; P = P.clone().addScaledVector(s.M.vel, t * this.lead); if (s.M.acc) P.addScaledVector(s.M.acc, .5 * t * t * this.lead); } else if (!s.M) P = s.o.clone().addScaledVector(s.d, Math.min(s.D, this.far || 60)); const g = this.gK ?? 1, r = solve(from, P, this.sightAt ? this.V : V, G * g); const vel = r.v; if (this.sightAt) vel.setLength(V);
    const F = new Flight(this, from, vel, { color: p.kit?.[1] === '#f4f1e8' ? '#e2362b' : this.two || this.P.length > 1 ? p.color : p.kit?.[1], trail: this.two ? p.color : undefined, wood: this.land?.wood, fire: this.flaming, k: this.arrowK || 1, g }); F.by = p; F.aimed = s; this.air.push(F); p.A.shoot(); Snd.loose(.6 + q.pull * .5); E.cam.shake(.012); if (this.paced === 1) { this.clk = 0; if (this.dial) this.drawClock(); } this.shots++; p.n++; this.c.rec?.mark?.('shot', { x: +q.x.toFixed(3), y: +q.y.toFixed(3), pull: +q.pull.toFixed(2) }); this.loosed?.(F, p, q); if (this.chase) this.follow(F);
  }
  struck(F, M, p, dir) { const q = F.by; if (!M.avoid) { this.hits++; q.hit++; q.streak++; } return M.hit?.(F, p, dir, M) ?? this.onHit?.(F, M, p, dir); }
  missed(F, p) { F.by.streak = 0; this.onMiss?.(F, p); }

  // ---------------------------------------------------------------- camera
  follow(F) { this.cf = { F, t: 0 }; }
  shot(dt) { // ride behind the arrow, then stop to look at where it went in
    const c = this.cf; c.t += dt; const F = c.F; if (F.live) { const d = F.v.clone().normalize(), b = clamp(c.t / .25); if (c.t > .08) { E.cam.k = 14; E.cam.to(F.p.clone().addScaledVector(d, -lerp(2.2, 1.5, b)).add(v(.18, .34, 0)), F.p.clone().addScaledVector(d, 6), 14, 40); } return true; }
    if (!c.end) { c.end = c.t; const d = c.F.v.clone().normalize(), a = F.at || F.p; c.p = a.clone().addScaledVector(d, -(F.mark ? 2.1 : 3)).add(v(F.mark ? .55 : .8, F.mark ? .28 : 1, 0)); c.l = F.mark?.look ? F.mark.look() : a.clone(); c.hold = F.mark ? 1.15 : .8; } E.cam.to(c.p, c.l, 9, F.mark ? 34 : 44); if (c.t - c.end > c.hold) { this.cf = null; this.back?.(); return false; } return true;
  }
  look(dt) {
    if (this.cf && this.shot(dt)) return; if (this.scene?.(dt)) return; const V = this.view; if (this.two) { const mid = this.P.reduce((a, p) => a + p.c.ax, 0) / 2, d = this.dirOf(this.P[0], mid * .22, -.1), o = this.eye(this.P[0]); E.cam.to(v(0, o.y + .5, (V.z ?? 3.1)), v(d.x * 20, o.y + d.y * 20 + (V.lift || 0), -20), 6, V.fov2 || 52); return; }
    const p = this.me1, z = smooth(.35, 1, p.c.pull) * (p.c.on ? 1 : 0), L = p.A.left ? -1 : 1; const d = this.dirOf(p, p.c.ax * V.follow, p.c.ay * V.follow), r = v().crossVectors(d, UP).normalize(), o = this.eye(p); const first = (this.c.opt?.('view') || 'eye') === 'eye', k = first ? z : z * .55; this.vk = lerp(this.vk || 0, first && this.up1 ? 1 : k, damp(6, dt)); const q = this.vk;
    const far = o.clone().addScaledVector(d, -(first ? lerp(2.0, .28, q) : lerp(2.5, 1.55, q)) * V.back).addScaledVector(r, L * (first ? lerp(.52, .10, q) + Math.sin(q * PI) * .22 : lerp(.62, .50, q))).addScaledVector(UP, first ? lerp(.22, .055, q) : lerp(.26, .16, q)); p.A.hide(q > .52 && first); E.cam.to(far, o.clone().addScaledVector(d, 30), this.cutNext ? 60 : 9, lerp(V.fov, V.zoom, this.zk = lerp(this.zk || 0, z, damp(8, dt)))); if (this.cutNext) { this.cutNext = 0; E.cam.cut(far, o.clone().addScaledVector(d, 30), V.fov); }
  }

  // ---------------------------------------------------------------- every frame
  step(dt) {
    this.t += dt; this.st += dt; this.runClock(dt); for (const m of this.marks) if (m.move !== false) m.track(dt); for (const p of new Set(this.two ? this.P : [this.me1])) {
      const c = p.c; if (!c.done || c.done !== this.t) { c.update(dt); c.done = this.t; } if (c.pull > .05 && c.pull < .97 && c.on) { p.ck = (p.ck || 0) + dt; if (p.ck > .11) { p.ck = 0; Snd.creak(c.pull); } }
      // holding a full draw gets harder
      const tired = clamp((c.held - 3.2) / 5) * this.shake, q = this.t; const wx = (Math.sin(q * 2.3 + p.i) * .6 + Math.sin(q * 5.1) * .4) * .035 * tired, wy = (Math.sin(q * 2.9 + 1) * .6 + Math.sin(q * 6.3 + p.i) * .4) * .045 * tired; p.sx = c.ax + wx; p.sy = c.ay + wy; if (tired) { const l = c.log[c.log.length - 1]; if (l) { l.x = p.sx; l.y = p.sy; } }
      const can = c.on && (!this.can || this.can(p)) && !this.over, s = this.target(p, p.sx, p.sy); p.aimed = s; const pt = this.sightAt ? s.o.clone().addScaledVector(s.d, this.sightAt) : s.p; p.look.lerp(pt, damp(24, dt)); const a = p.A, up = c.up && (c.on || this.keepUp); this.up1 = up; const from = a.h.pos(a.side === 'L' ? 'LeftArm' : 'RightArm'); const need = this.sightAt ? solve(from, pt, this.V, G * (this.gK ?? 1)).v.normalize() : pt.clone().sub(from).normalize(); p.aim.copy(need); a.lookAt = up ? p.look : null; a.update(dt, up, c.pull, p.aim);
      const show = can && c.up && !this.cf && !this.noSight; p.show = show; if (this.glass) { p.gk = lerp(p.gk || 0, show && c.pull > .12 ? 1 : 0, damp(10, dt)); p.pt = p.look; p.sight.glass(show && p.gk > .5, c.pull, c.full, this.glassAt(p)); if (p.gk < .5) p.sight.set(pt, c.pull, c.full, show && c.pull <= .12, ''); } else p.sight.set(pt, c.pull, c.full, show, this.two ? p.name : ''); if (this.pins && show) this.ladder(p, s);
      const live = this.isCam && p.inp.liveOK && p.inp.tracked && !up; a.h.live = p.inp.liveOK ? p.inp.live : null; a.h.upperOnly = true; a.h.liveW += ((live && a.k < .15 ? .75 : 0) - a.h.liveW) * damp(8, dt);
    }
    if (this.glass && !E.over) E.over = r => this.drawGlass(r); this['up_' + this.state]?.(dt); this.update?.(dt); for (const p of this.P) p.A.slim(false); for (const h of this.hs) h.update(dt); for (const p of this.two ? this.P : [this.me1]) { p.A.late(); p.A.h.apply(dt); p.A.bow.update(dt, p.c.on || p.c.pull > 0 ? p.c.pull : 0); p.A.slim(true); } for (const f of this.air) f.update(dt); if (this.air.length > 70) this.air.splice(0, this.air.length - 70).forEach(f => f.dispose()); this.look(dt);
  }
  // where on the screen the glass sits: x, y and radius, in half-heights
  glassAt(p) { const a = innerWidth / innerHeight; return this.two ? { x: (p.i ? .5 : -.5) , y: .12, R: Math.min(.56, a * .44) } : { x: 0, y: .10, R: this.glassR || .62 }; }
  drawGlass(r) { if (this.over && !this.P.some(p => p.gk > .05)) return; for (const p of this.two ? this.P : [this.me1]) { if (!(p.gk > .04) || !p.pt) continue; const L = p.lens ||= new Lens(), g = this.glassAt(p); L.k = p.gk; L.draw(r, this.eye(p), p.pt, this.glass, g.x, g.y, g.R * lerp(.8, 1, p.gk)); } }
  // how far an arrow falls beyond the distance the sight is set for, drawn as marks under the ring
  ladder(p, s) { const f = this.glass && p.gk > .5 ? this.glassAt(p).R * innerHeight / 2 / Math.tan(this.glass * PI / 360) : innerHeight / 2 / Math.tan(E.cam.c.fov * PI / 360), drop = D => { const a = solve(v(), v(0, 0, -D), this.V).v; return Math.asin(a.y / a.length()); }, b = drop(this.sightAt); p.sight.ladder(this.pins.map(D => [D, Math.tan(drop(D) - b) * f])); }
  // an extra word above a hit
  pop(p, t, color = '#ffd21f') { const e = document.createElement('div'); e.className = 'pop'; e.textContent = t; e.style.color = color; const q = p.clone().project(E.cam.c); if (q.z > 1) return; e.style.left = (q.x * .5 + .5) * 100 + '%'; e.style.top = (.5 - q.y * .5) * 100 + '%'; document.querySelector('#hud').append(e); setTimeout(() => e.remove(), 900); }
  finish(r, delay) { this.arm(false); this.P.forEach(p => { p.gk = 0; p.sight.glass(false); p.sight.set(p.look, 0, false, false); }); super.finish(r, delay); }
  dispose() { E.over = null; this.dial?.e.remove(); this.P.forEach(p => { p.lens?.dispose(); p.sight.remove(); p.c.dispose(); p.A.dispose(); }); document.querySelectorAll('#hud .pop').forEach(e => e.remove()); super.dispose(); }
}
