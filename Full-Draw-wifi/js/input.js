// Turns the webcam (or keyboard and mouse) into athlete input: a live pose, body signals and gesture events.
import * as THREE from 'three';
import { Pose, solvePose } from './human.js';
import { Sense } from './sense.js';

const V = THREE.Vector3, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
class Euro { // One Euro filter: steady when still, quick when moving
  constructor(min = 1.4, beta = .9) { this.min = min; this.beta = beta; this.x = null; this.dx = 0; }
  f(x, dt) { if (this.x === null) { this.x = x; return x; } const a = c => { const r = 2 * Math.PI * c * dt; return r / (r + 1); }; const d = (x - this.x) / dt; this.dx += (d - this.dx) * a(1.2); return this.x += (x - this.x) * a(this.min + this.beta * Math.abs(this.dx)); }
}
const LM = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lIn: 19, rIn: 20, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
const KEEP = Object.values(LM);

// Which keys each person uses. Alone you have them all; two people share the keyboard and the mouse.
const KEYS = {
  one: { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], jump: ['Space'], hi: ['ShiftLeft', 'ShiftRight', 'KeyF'], lo: ['KeyG', 'KeyV'], act: [] },
  p1: { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], jump: ['Space'], hi: ['KeyE'], lo: ['KeyQ'], act: [] },
  p2: { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], jump: ['ShiftRight'], hi: ['Period'], lo: ['Slash'], act: ['Enter', 'NumpadEnter'] },
};
const PT = 33 * 7;

export class Input {
  constructor(main = null) {
    this.main = main; this.person = main ? 1 : 0; this.map = main ? KEYS.p2 : KEYS.one; this.two = false;
    this.mode = 'keys'; this.tracked = false; this.state = 'off'; this.latency = 0; this.fps = 0;
    this.x = 0; this.lean = 0; this.crouch = 0; this.jumpH = 0; this.run = 0; this.steps = 0; this.energy = 0; this.lower = true; this.handsUp = false; this.guardHead = false; this.guardBody = false;
    const h = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sp: 0, reach: 0 }); this.L = h(); this.R = h();
    this.cursor = { x: .5, y: .5, on: false, hand: 'R' }; this.pointer = { x: .5, y: .5 }; this.aim = { x: 0, y: 0 };
    this.live = { pose: new Pose(), full: false }; this.subs = []; this.keys = new Set(); this.video = null; this.lm = null; this.w = null; this.handed = 'R';
    this.f = {}; this.lastT = 0; this.stepT = []; this.goal = new Pose(); this.legs = 0; this.slip = 0; this.near = 1; this.lag = 80; this.now = () => performance.now();
    this.sense = new Sense((e, d) => this.sensed(e, d));
    this.bindKeys(); this.voice = main ? main.voice : new Voice(this);
  }
  on(ev, fn) { const s = { ev, fn }; this.subs.push(s); return () => { const i = this.subs.indexOf(s); if (i >= 0) this.subs.splice(i, 1); }; }
  clear() { this.subs = this.subs.filter(s => s.keep); }
  emit(ev, d = {}) { for (const s of [...this.subs]) if (s.ev === ev || s.ev === '*') s.fn(d, ev); }

  // ---------------------------------------------------------------- a second person in front of the camera, or at the keyboard
  pair(on) {
    const m = this.mate ||= new Input(this); this.two = m.two = !!on; this.map = on ? KEYS.p1 : KEYS.one; for (const i of [this, m]) { i.keys.clear(); i.hold = 0; i.run = 0; i.stepT = []; i.at = null; i.sense.reset(); } if (on) { m.clear(); m.tracked = m.liveOK = false; m.lm = null; m.cursor.on = false; m.instant = false; } this.share();
    if (this.engine && this.people !== (on ? 2 : 1)) { this.people = on ? 2 : 1; this.engine.people?.(this.people); }
    const t = this.stream?.getVideoTracks?.()[0]; if (t?.applyConstraints && this.wide !== !!on) { this.wide = !!on; for (const q of [t, this.tap]) q?.applyConstraints(on ? { width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 640 }, height: { ideal: 480 } }).catch(() => { }); }
  }
  share() { const m = this.mate; if (m) { m.mode = this.mode; m.latency = this.latency; m.lag = this.lag; m.now = this.now; m.armKick = this.armKick; m.state = this.state; m.video = this.video; m.aspect = this.aspect; } }
  recentre() { this.recalibrate(); if (this.two) this.mate.recalibrate(); }
  // Every person found in the picture, given to the player they belong to: by position first, then by where each was last seen.
  onPose(o, ts) {
    if (!this.two) return this.feed(o, ts); this.share(); const as = this.aspect || 1.333, L = []; for (let k = 0; o && k < o.length / PT; k++) { const a = o.subarray(k * PT, (k + 1) * PT), X = i => a[i * 7] * as, Y = i => a[i * 7 + 1]; if (Math.min(a[11 * 7 + 6], a[12 * 7 + 6]) < .3) continue; const x = (X(11) + X(12)) / 2, y = (Y(11) + Y(12)) / 2, t = Math.max(.05, Math.hypot(x - (X(23) + X(24)) / 2, y - (Y(23) + Y(24)) / 2)); if (L.some(q => Math.hypot(q.x - x, q.y - y) < .4 * Math.max(q.t, t))) continue; L.push({ a, x, y, t }); }
    const S = [this, this.mate], seen = S.map(s => s.at && ts - s.at.ts < 1300 ? s.at : null), d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y); let got = [null, null];
    if (L.length > 1) { L.sort((p, q) => q.t - p.t); L.length = 2; L.sort((p, q) => q.x - p.x); if (seen[0] && seen[1]) got = d(L[0], seen[0]) + d(L[1], seen[1]) <= d(L[1], seen[0]) + d(L[0], seen[1]) ? L : [L[1], L[0]]; else if (seen[0]) got = d(L[0], seen[0]) <= d(L[1], seen[0]) ? L : [L[1], L[0]]; else if (seen[1]) got = d(L[1], seen[1]) <= d(L[0], seen[1]) ? L : [L[1], L[0]]; else got = [...L]; }
    else if (L.length) { const p = L[0]; let k; if (seen[0] && seen[1]) k = d(p, seen[0]) <= d(p, seen[1]) ? 0 : 1; else if (seen[0]) k = d(p, seen[0]) < 1.3 * p.t ? 0 : 1; else if (seen[1]) k = d(p, seen[1]) < 1.3 * p.t ? 1 : 0; else k = p.x > as / 2 ? 0 : 1; got[k] = p; }
    S.forEach((s, i) => { const p = got[i]; if (p) s.at = { x: p.x, y: p.y, ts }; s.feed(p ? p.a : null, ts); }); this.lastT = ts;
  }

  // ---------------------------------------------------------------- camera
  async startCamera(note = () => { }) {
    this.state = 'asking'; note('Waiting for camera permission');
    const st = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, facingMode: 'user' }, audio: false });
    const v = this.video = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = st; await v.play(); this.stream = st;
    this.state = 'loading'; note('Loading body tracking');
    if (!this.engine) { this.engine = await this.makeEngine(note); this.people = 1; } this.wide = false;
    this.direct = false; if (window.MediaStreamTrackProcessor && this.engine.stream && !/[?&]frames/.test(location.search)) try { this.engine.stream(new MediaStreamTrackProcessor({ track: this.tap = st.getVideoTracks()[0].clone(), maxBufferSize: 1 }).readable); this.direct = true; } catch (e) { console.info('Reading the camera through the page instead:', e.message); }
    this.mode = 'camera'; this.state = 'on'; this.latency = .1; this.recalibrate(); this.pump(); return true;
  }
  stopCamera() { this.stream?.getTracks().forEach(t => t.stop()); this.tap?.stop(); this.tap = null; this.stream = null; this.video = null; this.mode = 'keys'; this.state = 'off'; this.tracked = false; this.latency = 0; this.liveOK = false; }
  async makeEngine(note) {
    const base = new URL('../vendor/', import.meta.url).href, src = new URL('./pose-worker.js', import.meta.url).href, delegate = /[?&]cpu/.test(location.search) ? 'CPU' : Input.pref() || 'GPU';
    const viaWorker = () => new Promise((ok, no) => {
      let w; try { w = new Worker(src); } catch (e) { return no(e); }
      const to = setTimeout(() => no(new Error('timeout')), 60000);
      w.onerror = e => { clearTimeout(to); no(new Error(e.message || 'worker error')); };
      w.onmessage = e => { const m = e.data; if (m.t === 'ready') { clearTimeout(to); this.delegate = m.d + ' worker'; w.onmessage = x => { if (x.data.t === 'pose') this.engineCb?.(x.data); else if (x.data.t === 'using') { this.delegate = x.data.d + ' worker'; this.engineUse?.(x.data.d); } }; ok({ send: (img, ts) => w.postMessage({ t: 'frame', img, ts }, [img]), people: n => w.postMessage({ t: 'people', n }), stream: r => w.postMessage({ t: 'stream', readable: r }, [r]), use: d => new Promise(done => { this.engineUse = done; w.postMessage({ t: 'use', d }); }) }); } else if (m.t === 'fail') { clearTimeout(to); no(new Error(m.msg)); } else if (m.t === 'note') note('Loading body tracking'); };
      w.postMessage({ t: 'init', base, delegate });
    });
    try { return await viaWorker(); } catch (e) {
      console.info('Pose worker unavailable, using main thread:', e.message);
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
      const E = window.PoseEngine; this.delegate = await E.init(base, delegate) + ' main';
      return { people: n => E.people(n), send: (img, ts) => { const t0 = performance.now(), o = E.detect(img, ts); img.close?.(); this.engineCb?.({ o, ts, ms: performance.now() - t0 }); } };
    }
  }
  // Every new camera picture goes to the tracker whole, with the moment it was taken. Pictures that arrive while it is busy are skipped, so it never falls behind.
  pump() {
    let busy = false, lastV = -1; const T = this.speed = { ms: [], n: 0, cam: 30, seen: 0, tried: /[?&]cpu/.test(location.search) || !!Input.pref() }; this.engineCb = m => { busy = false; if (this.mode !== 'camera') return; if (m.err) console.warn(m.err); if (m.sent) { T.skew = Math.min((T.skew ?? Infinity) + .004, this.now() - m.sent); if (Math.abs(this.now() - m.sent - T.skew) > 1000) T.skew = this.now() - m.sent; m.ts = m.sent + T.skew - m.age; /* the two threads' clocks can differ, above all after the laptop has slept */ T.sent = this.now() - m.ms; if (this.video?.videoWidth) this.aspect = this.video.videoWidth / this.video.videoHeight; } this.inferMs = m.ms; const now = this.now(); T.ms.push(now - T.sent); if (T.ms.length > 45) T.ms.shift(); T.n++; if (T.prev) { T.gap = lerp(T.gap || 33, Math.min(400, now - T.prev), .05); T.fps = 1000 / T.gap; } T.prev = now; const tot = this.video?.getVideoPlaybackQuality?.().totalVideoFrames; if (tot && !(now - T.vt < 1500)) { if (T.vt && tot > T.vn) T.cam = 1000 * (tot - T.vn) / (now - T.vt); T.vt = now; T.vn = tot; } this.lag = lerp(this.lag, cl(now - m.ts, 5, 400), .08); this.latency = this.lag / 1000; this.onPose(m.o, m.ts); this.tune(); };
    if (this.direct) return; const tick = async (now, meta) => {
      if (this.mode !== 'camera' || !this.video) return;
      const v = this.video, t = performance.now();
      if (!busy && !this.swapping && v.readyState >= 2 && v.currentTime !== lastV) { lastV = v.currentTime; busy = true; const took = meta?.captureTime, at = took && t - took > 0 && t - took < 300 ? took : t - 45; try { const big = v.videoWidth > (this.two ? 1000 : 800), w = this.two ? 960 : 640; const img = await (big ? createImageBitmap(v, { resizeWidth: w, resizeHeight: Math.round(w * v.videoHeight / v.videoWidth), resizeQuality: 'medium' }) : createImageBitmap(v)); this.aspect = v.videoWidth / v.videoHeight; T.sent = performance.now(); this.engine.send(img, at); } catch (e) { busy = false; } }
      v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    }; tick();
    clearInterval(this.guard); this.guard = setInterval(() => { if (performance.now() - this.lastT > 1500) busy = false; }, 700);
  }
  // The graphics chip is usually quickest for tracking, but it is also drawing the game. If it is struggling, try the processor and keep whichever is faster.
  async tune() {
    const T = this.speed; if (T.tried || T.n < 70 || this.two || !this.engine.use) return; const mid = () => [...T.ms].sort((a, b) => a - b)[T.ms.length >> 1]; if (!T.first) { if (mid() < 26) { T.tried = true; return; } T.first = mid(); T.n = 20; T.ms.length = 0; await this.use('CPU'); return; }
    T.tried = true; const cpu = mid(); if (cpu > T.first * .92) await this.use('GPU'); Input.pref(cpu > T.first * .92 ? 'GPU' : 'CPU');
  }
  async use(d) { this.swapping = true; try { await Promise.race([this.engine.use(d), new Promise(r => setTimeout(r, 9000))]); } finally { this.swapping = false; } }
  static pref(d) { try { if (d) localStorage.setItem('arena.tracker', d); return localStorage.getItem('arena.tracker'); } catch (e) { return null; } }
  recalibrate() { this.sense.recentre(); }

  feed(o, ts) {
    if (!o) { this.lost = (this.lost || 0) + 1; if (this.lost > 8) { this.tracked = false; this.run = 0; this.cursor.on = false; } return; }
    this.lost = 0; const dt = cl((ts - (this.fedT || ts - 33)) / 1000, .008, .15); this.fedT = this.lastT = ts; this.fps = lerp(this.fps || 30, 1 / dt, .1); const F = this.f, as = this.aspect || 1.333;
    const P = this.P ||= {}, S = this.S ||= {}; // P: world points (athlete frame), S: picture points
    for (const [n, i] of Object.entries(LM)) {
      const k = i * 7, fl = F[i] ||= [new Euro(2.2, 1.6), new Euro(2.2, 1.6), new Euro(1.1, .8), new Euro(3, 12), new Euro(3, 12)]; const p = P[n] ||= new V(), s = S[n] ||= { x: 0, y: 0, v: 0 };
      p.set(fl[0].f(o[k + 3], dt), fl[1].f(-o[k + 4], dt), fl[2].f(-o[k + 5], dt)); s.x = fl[3].f(o[k] * as, dt); s.y = fl[4].f(o[k + 1], dt); s.v = lerp(s.v, o[k + 6], .3);
    }
    this.lm = S; this.tracked = S.lSh.v > .4 && S.rSh.v > .4; if (!this.tracked) return; this.rec?.frame(this.person, ts, o, as);
    // legs only count once the camera has clearly seen them for a while
    const sure = Math.min(S.lKn.v, S.rKn.v, S.lAn.v, S.rAn.v) > .72 && Math.max(S.lAn.y, S.rAn.y) < .985; this.legs = cl(this.legs + (sure ? dt / 1.2 : -dt / .25)); this.feet = this.legs >= 1 || this.feet && this.legs > .3; this.lower = this.feet;
    this.raw?.(o, as, ts); const Q = this.sense; Q.hand = this.handed; Q.soft = this.soft; if (!Q.feed(o, as, ts / 1000)) return; this.read?.(Q, ts / 1000);
    this.x = Q.x; this.lean = Q.lean; this.slip = Q.slip; this.crouch = Q.crouch; this.jumpH = Q.jumpH; this.run = Q.run; this.near = Q.near; this.handsUp = Q.handsUp; this.guardHead = Q.guardHead; this.guardBody = Q.guardBody;
    for (const s of ['L', 'R']) { const h = this[s], q = Q[s]; h.x = q.x; h.y = q.y; h.z = q.z; h.ix = q.x * 2; h.iy = q.y * 2; h.vx = q.vx; h.vy = q.vy; h.vz = q.vz; h.sp = q.v; h.reach = q.r; h.vis = q.vis; }
    const L = this.L, R = this.R; this.energy = lerp(this.energy, cl((L.sp + R.sp) * .16 + this.run * .9 + Math.abs(Q.jumpV) * .2, 0, 2), .08); if (this.feet) this.kicks(ts / 1000, dt);
    // ---- the raised hand, as a place on the screen
    const c = this.cursor, p = Q.point; c.on = !!p; if (p) { c.hand = p.side; const sm = cl(Math.hypot(p.x - c.x, p.y - c.y) * 5 + .12, .16, .75); if (!c.was) { c.x = p.x; c.y = p.y; } c.x = lerp(c.x, p.x, sm); c.y = lerp(c.y, p.y, sm); } c.was = c.on;
    const H = this[c.hand]; this.aim.x = cl(H.ix - (c.hand === 'R' ? .45 : -.45), -1, 1); this.aim.y = cl(H.iy + .05, -1, 1);
    this.solve(P, S, this.feet); if (!this.liveOK) this.live.pose.copy(this.goal); this.liveOK = true;
  }
  // What the movement reader noticed, passed on to the game with how long ago it really happened.
  sensed(e, d) {
    d.age = cl(this.now() / 1000 - (d.at ?? 0), 0, .6); this.rec?.event(this.person, e, d);
    if (this.phone && /^(swing|release|kick|step|jump)$/.test(e) && this.phone.covers(e)) return; // the phone is doing this job, and does it better
    if (e === 'step') { this.steps++; d.n = this.steps; } if (e === 'pose') return this.emit('pose', d); this.emit(e, d);
    if (e === 'swing') { this.emit('release', { ...d }); if (this.armKick && !this.feet) this.emit('kick', { foot: d.hand, power: cl(d.power * .8 + .2), dx: d.dx, dy: cl(d.dy * .5 + .35), age: d.age }); }
  }
  kicks(now, dt) {
    const S = this.S, m = this.sense.m, g_ = this.g ||= { L: {}, R: {} }; for (const [s, a, h] of [['L', 'lAn', 'lHip'], ['R', 'rAn', 'rHip']]) {
      const g = g_[s], x = -(S[a].x - S[h].x) / m, y = -(S[a].y - S[h].y) / m; if (g.x === undefined || dt > .14) { g.x = x; g.y = y; g.vx = g.vy = 0; } g.vx = lerp(g.vx, (x - g.x) / dt, .6); g.vy = lerp(g.vy, (y - g.y) / dt, .6); g.x = x; g.y = y; const sp = Math.hypot(g.vx, g.vy);
      const o = g_[s === 'L' ? 'R' : 'L'], lift = y - (o.y ?? y); if (sp > (this.run > .2 ? 2.4 : 1.4) && lift > .07 && now - (g.t || 0) > .55 && g.vy > -.4 && this.run < .35 && !this.sense.jumping && this.crouch < .5) { g.t = now; this.emit('kick', { foot: s, power: cl(.34 + (sp - 1.35) / 2.8), dx: cl(g.vx / 2.4, -1, 1), dy: cl(lift * 2, 0, 1) }); }
    }
  }
  solve(P, S, feet) {
    const d = this.d ||= { hipX: new V(1, 0, 0), up: new V(0, 1, 0), shX: new V(1, 0, 0), up2: new V(0, 1, 0), face: new V(0, 0, 1), LA: new V(), LF: new V(), RA: new V(), RF: new V(), LU: new V(0, -1, 0), LL_: new V(0, -1, 0), RU: new V(0, -1, 0), RL_: new V(0, -1, 0) };
    // MediaPipe x grows toward the person's left, which is +X for the athlete rig too
    const sub = (o, a, b) => o.copy(a).sub(b).normalize(); const hips = Math.min(S.lHip.v, S.rHip.v) > .35;
    sub(d.shX, P.lSh, P.rSh); d.shX.z *= .8; d.shX.normalize(); const mid = this.m1 ||= new V(), hm = this.m2 ||= new V(); mid.copy(P.lSh).add(P.rSh).multiplyScalar(.5); hm.copy(P.lHip).add(P.rHip).multiplyScalar(.5);
    if (hips) { sub(d.up, mid, hm); d.up.z *= .55; d.up.normalize(); sub(d.hipX, P.lHip, P.rHip); d.hipX.z *= .7; d.hipX.normalize(); } else { d.up.set(0, 1, 0); d.hipX.copy(d.shX); } d.up2.copy(d.up);
    const ear = this.m3 ||= new V(); ear.copy(P.lEar).add(P.rEar).multiplyScalar(.5); d.face.copy(P.nose).sub(ear).normalize(); d.face.y += .12; d.face.normalize();
    sub(d.LA, P.lEl, P.lSh); sub(d.LF, P.lWr, P.lEl); sub(d.RA, P.rEl, P.rSh); sub(d.RF, P.rWr, P.rEl);
    const legs = feet && hips; if (legs) { sub(d.LU, P.lKn, P.lHip); sub(d.LL_, P.lAn, P.lKn); sub(d.RU, P.rKn, P.rHip); sub(d.RL_, P.rAn, P.rKn); }
    solvePose(d, this.goal, d); this.live.full = legs; this.goal.p[1] = 1;
  }

  // ---------------------------------------------------------------- keyboard and mouse
  has(n) { return this.map[n].some(c => this.keys.has(c)); }
  get idle() { return this.main ? !this.main.two : false; }
  bindKeys() {
    const k = this.keys; let down = 0, btn = 0; const P = this.pointer; const game = e => !e.target.closest?.('button,input,select,a,dialog,.ui-block'), second = !!this.main, mine = c => !this.two || Object.values(this.map).some(l => l.includes(c));
    const press = () => { if (this.instant) return this.action('R', .72); down = performance.now(); this.hold = down; this.emit('hold', {}); }, lift = b => { if (!down || this.mode !== 'keys') { down = 0; return; } const held = (performance.now() - down) / 1000; down = 0; this.hold = 0; this.action(b === 2 ? 'L' : 'R', this.chargeOf(held)); };
    addEventListener('keydown', e => {
      if (this.idle) return; if (/Arrow|Space/.test(e.code) && !second) e.preventDefault(); if (e.repeat || !mine(e.code)) return; k.add(e.code); this.emit('key', { code: e.code }); if (this.mode !== 'keys') return; const M = this.map, c = e.code;
      if (M.jump.includes(c)) { this.jumpAt = performance.now() / 1000; this.emit('jump', { power: .8 }); }
      if (M.act.includes(c) && game(e)) { e.preventDefault(); this.point(); press(); }
      if (this.two) return; if (c === 'KeyJ' || c === 'KeyK') this.emit('punch', { hand: c === 'KeyJ' ? 'L' : 'R', level: k.has('ArrowDown') || k.has('KeyS') ? 'body' : 'head', power: .75 });
      if (c === 'KeyA' || c === 'KeyD' || c === 'KeyQ' || c === 'KeyE') { const t = performance.now() / 1000; if (c !== this.lastTap) { this.lastTap = c; this.stepT.push(t); this.steps++; this.emit('step', { n: this.steps }); } }
    });
    addEventListener('keyup', e => { k.delete(e.code); if (this.map.act.includes(e.code)) lift(0); }); addEventListener('blur', () => k.clear()); if (second) return;
    const at = e => { P.x = this.two ? cl(e.clientX / innerWidth * 2) : e.clientX / innerWidth; P.y = e.clientY / innerHeight; };
    addEventListener('pointermove', e => { at(e); this.emit('point', P); });
    addEventListener('pointerdown', e => { at(e); if (this.mode !== 'keys' || !game(e)) return; if (this.instant) return this.action(e.button === 2 ? 'L' : 'R', .72); btn = e.button; press(); });
    addEventListener('pointerup', () => lift(btn));
    addEventListener('contextmenu', e => { if (game(e)) e.preventDefault(); });
  }
  // the second player has no mouse, so the arrow keys push an invisible one around
  point(dt = 1) { if (!this.main) return; const x = .5 + ((this.has('right') ? 1 : 0) - (this.has('left') ? 1 : 0)) * .34, y = .5 + ((this.has('down') ? 1 : 0) - (this.has('up') ? 1 : 0)) * .28, a = 1 - Math.exp(-dt * 12); this.pointer.x = lerp(this.pointer.x, x, a); this.pointer.y = lerp(this.pointer.y, y, a); }
  chargeOf(t) { const u = t / 1.0; return cl(u < 1 ? .12 + .88 * u : 1); }
  get charge() { return this.hold ? this.chargeOf((performance.now() - this.hold) / 1000) : 0; }
  action(hand, power) { // one click stands in for whichever gesture the sport listens to
    const dx = cl((this.pointer.x - .5) * 2.4, -1, 1), y = .5 - this.pointer.y, dy = cl(y * 2.4, -1, 1); const type = y > .22 ? 'over' : y < -.22 ? 'under' : dx < 0 ? 'fore' : 'back'; const o = { hand, power, speed: 1.5 + power * 4.2, dx, dy, dz: 1, x: dx, y: dy, lo: -.8, hi: dy, across: 0, type, keys: true };
    this.emit('swing', o); this.emit('release', o); this.emit('punch', { hand: hand === 'R' ? 'R' : 'L', level: y > -.02 ? 'head' : 'body', power: .5 + power * .5 }); this.emit('kick', { foot: hand, power, dx, dy: cl(dy * .5 + .5), keys: true }); this.emit('bump', { power, dx }); this.emit('set', { power, dx }); this.emit('bat', { power, dir: 1, dy, keys: true });
  }
  update(dt) {
    if (this.two && !this.main) { this.share(); this.mate.update(dt); } if (this.liveOK) this.live.pose.blend(this.goal, 1 - Math.exp(-dt * 34)); if (this.mode !== 'keys') return; const ax = (this.has('right') ? 1 : 0) - (this.has('left') ? 1 : 0), now = performance.now() / 1000; this.point(dt);
    this.x = lerp(this.x, ax, 1 - Math.exp(-dt * 7)); this.lean = this.x; this.crouch = lerp(this.crouch, this.has('down') ? 1 : 0, 1 - Math.exp(-dt * 9)); this.stepT = this.stepT.filter(t => now - t < 1); const tap = this.stepT.length > 1 ? this.stepT.length / 7.5 : 0; this.run = lerp(this.run, Math.max(this.has('up') ? .82 : 0, cl(tap, 0, 1.2)), 1 - Math.exp(-dt * 4)); if (this.has('up')) { this.kt = (this.kt || 0) + dt; if (this.kt > .22) { this.kt = 0; this.steps++; this.emit('step', { n: this.steps }); } }
    this.guardHead = this.has('hi'); this.guardBody = this.has('lo'); this.handsUp = this.keys.has('KeyH') || this.has('jump'); this.energy = lerp(this.energy, cl(this.run * .8 + (this.hold ? .3 : 0), 0, 1), .05);
    this.aim.x = cl((this.pointer.x - .5) * 2, -1, 1); this.aim.y = cl((.5 - this.pointer.y) * 2, -1, 1); this.jumpH = 0;
  }
  // the camera is quick but the tracking can't keep up
  get starved() { const T = this.speed; return this.mode === 'camera' && !!T && T.n > 60 && !this.swapping && T.cam > 20 && T.fps < T.cam * .7; }
  get steer() { return cl(this.mode === 'keys' ? this.x : this.x * .75 + this.lean * .6, -1, 1); }
}

// ------------------------------------------------------------------ voice commands
export class Voice {
  constructor(inp) { this.inp = inp; this.C = window.SpeechRecognition || window.webkitSpeechRecognition; this.on = false; this.state = this.C ? 'off' : 'none'; }
  async start() {
    if (!this.C || this.on) return this.on; const r = this.r = new this.C(); r.continuous = true; r.interimResults = true; r.lang = 'en-US'; r.maxAlternatives = 2; this.seen = '';
    return new Promise(ok => {
      r.onstart = () => { this.on = true; this.state = 'on'; ok(true); };
      r.onerror = e => { if (/not-allowed|service|audio-capture/.test(e.error)) { this.on = false; this.dead = true; this.state = 'blocked'; ok(false); } };
      r.onend = () => { if (this.on && !this.dead) setTimeout(() => { try { r.start(); } catch (e) { } }, 250); };
      r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.toLowerCase().trim(), key = i + ':' + t; if (key === this.seen) continue; this.seen = key; this.heard(t, e.results[i].isFinal); } };
      try { r.start(); } catch (e) { ok(false); }
    });
  }
  stop() { this.on = false; this.state = 'off'; try { this.r?.stop(); } catch (e) { } }
  heard(t, final) { const now = performance.now(); for (const [cmd, re] of Voice.WORDS) if (re.test(t)) { if (this.lastCmd === cmd && now - this.lastAt < 1300) return; this.lastCmd = cmd; this.lastAt = now; this.inp.emit('voice', { cmd, text: t }); return; } if (final) this.inp.emit('voice', { cmd: 'text', text: t }); }
  tick() { }
}
Voice.WORDS = [['hike', /\b(hike|hut|hi[gk]h?|hiked|height)\b/], ['driver', /\b(driver|drive|wood)\b/], ['putter', /\b(putter|putt|put her|potter)\b/], ['wedge', /\b(wedge|wage|which)\b/], ['iron', /\b(iron|irons|island)\b/], ['practice', /\b(practi[cs]e|practise shot)\b/], ['pause', /\b(pause|stop|wait)\b/], ['resume', /\b(resume|continue|play on)\b/], ['menu', /\b(main menu|menu|exit|quit)\b/], ['one', /\b(one|left play|play one|won)\b/], ['two', /\b(two|middle|play two|to)\b/], ['three', /\b(three|right play|play three|tree)\b/], ['start', /\b(start|begin|let'?s go|ready)\b/]];
