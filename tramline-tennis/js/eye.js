// Camera control: turns joint positions into swings, tosses and steps.
//
// The player faces the camera, so their right is on the left of the raw picture.
// Everything here is in the player's own frame, in metres, with x to their right.

const J = { nose: 0, sl: 1, sr: 2, el: 3, er: 4, wl: 5, wr: 6, hl: 7, hr: 8 };

// One tracked player.
class Body {
  constructor(on) { this.on = on; this.hand = 1; this.sense = 1; this.reset(); }

  reset() {
    this.seen = 0; this.good = 0; this.torso = 0; this.was = null; this.hot = null; this.cool = 0; this.armUp = false; this.holds = {}; this.point = null;
    this.home = null; this.step = { x: 0, y: 0 }; this.mid = null; this.vWas = null;
  }

  // A pose held for `need` ms counts once, until it is let go. Brief tracking dropouts are forgiven.
  pose(name, on, at, need) {
    const g = this.holds[name] || (this.holds[name] = { from: 0, last: 0, done: false, v: 0 });
    if (on) {
      if (!g.from) g.from = at;
      g.last = at;
    } else if (at - g.last > 220) {
      g.from = 0;
      g.done = false;
    }
    const v = g.from && !g.done ? (at - g.from) / need : 0;
    g.v = v > 0.2 ? Math.min(1, v) : 0;
    if (on && v >= 1) { g.done = true; g.v = 0; this.on(name, { at }); }
  }

  // P: nine [x, y, visibility] joints in 0..1 picture units. asp: picture width / height.
  feed(P, asp, at) {
    const pt = i => ({ x: -P[i][0] * asp, y: -P[i][1], v: P[i][2] });
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const S = mid(pt(J.sl), pt(J.sr)), H = mid(pt(J.hl), pt(J.hr)), nose = pt(J.nose);
    const hipsOk = Math.min(P[J.hl][2], P[J.hr][2]) > 0.4 && Math.max(P[J.hl][1], P[J.hr][1]) < 1.05;
    // Shoulder to hip is about half a metre and barely changes as you turn: that is the ruler.
    // Without hips, nose to shoulders gives a rougher one.
    const len = hipsOk ? Math.hypot(S.x - H.x, S.y - H.y) / 0.50 : Math.hypot(S.x - nose.x, S.y - nose.y) / 0.27;
    if (!(len > 0.05)) return;
    this.torso = this.torso ? this.torso * 0.92 + len * 0.08 : len;
    const m = v => v / this.torso;
    this.seen = at;
    this.good = hipsOk && P[J.sl][2] > 0.5 && P[J.sr][2] > 0.5 ? Math.min(40, this.good + 1) : Math.max(0, this.good - 2);
    this.mid = -(hipsOk ? H.x : S.x) / asp;
    this.place = { x: hipsOk ? H.x : S.x, size: this.torso };

    // --- where they stand, against where they stood between points
    if (!this.home) this.home = { ...this.place };
    const dx = m(this.place.x - this.home.x), near = this.place.size / this.home.size;
    const dead = (v, a, b) => Math.sign(v) * clamp((Math.abs(v) - a) / (b - a), 0, 1);
    this.step.x += (dead(dx, 0.10, 0.45) - this.step.x) * 0.5;
    this.step.y = near > 1.17 ? 1 : near < 0.86 ? -1 : 0;

    // --- the other hand going up is the toss
    const right = this.hand > 0, free = pt(right ? J.wl : J.wr), hold = pt(right ? J.wr : J.wl), elb = pt(right ? J.er : J.el);
    const up = free.v > 0.35 && m(free.y - nose.y) > 0.10, both = up && hold.v > 0.35 && m(hold.y - nose.y) > 0.10;
    if (up && !this.armUp) this.on('toss', { at });
    this.armUp = up;
    // Both hands up means forward. Forearms crossed in an X, hands above elbows, means back or pause.
    // Hands held together on a racket, or arms folded at the waist, are neither.
    const L = pt(J.wl), R = pt(J.wr), eL = pt(J.el), eR = pt(J.er);
    const cross = !both && Math.min(L.v, R.v) > 0.3 && m(R.x - L.x) < -0.09 && m(L.y - eL.y) > 0.04 && m(R.y - eR.y) > 0.04 && Math.min(m(L.y - S.y), m(R.y - S.y)) > -0.38 && m(Math.hypot(L.x - R.x, L.y - R.y)) < 0.5;
    this.pose('both', both, at, 1200);
    this.pose('cross', cross, at, 900);

    // --- a raised hand is a pointer: a comfortable box beside the shoulder maps to the screen
    const box = (q, s) => ({ x: (m(q.x - S.x) * s + 0.02) / 0.58, y: 1 - (m(q.y - S.y) + 0.14) / 0.50, up: q.v > 0.4 && m(q.y - S.y) > -0.27, s });
    const a = box(hold, this.hand), b = box(free, -this.hand), p = a.up ? a : b;
    this.point = p.up && !both && !cross ? { x: clamp(p.s > 0 ? p.x : 1 - p.x, 0, 1), y: clamp(p.y, 0, 1), at } : null;

    // --- the racket hand; a blurred wrist falls back on the elbow, which moves about half as far
    const sure = hold.v > 0.35, k = sure ? 1 : 1.9, q = sure ? hold : elb, now = { x: q.x - S.x, y: q.y - S.y, sure, at };
    const w = this.was;
    this.was = now;
    if (!w || w.sure !== sure || at - w.at > 180 || at <= w.at) { this.vWas = null; return; }
    const dt = (at - w.at) / 1000, vx = m(now.x - w.x) / dt * k, vy = m(now.y - w.y) / dt * k, v = Math.hypot(vx, vy);
    if (v > 22) return;                                   // the tracker jumped to something else
    const go = 2.6 / this.sense, h = this.hot, turned = h && vx * h.vx + vy * h.vy < 0;
    if (h) {
      h.dx += vx * dt; h.dy += vy * dt; h.n++;
      if (v > h.v && !turned) { h.v = v; h.vx = vx; h.vy = vy; h.at = (at + w.at) / 2; }
      if (v < h.v * 0.78 || turned || at - h.t0 > 190) this.done(at);
    }
    if (!this.hot && v > go && (at > this.cool || (this.lastV && vx * this.lastV.x + vy * this.lastV.y < 0))) this.hot = { v, vx, vy, at: (at + w.at) / 2, t0: at, dx: vx * dt, dy: vy * dt, n: 1 };
  }

  done(at) {
    const h = this.hot, reach = Math.hypot(h.dx, h.dy);
    this.hot = null;
    // Small twitches don't travel far enough to be a stroke.
    if (reach < 0.16) return;
    this.lastV = { x: h.vx, y: h.vy };
    this.cool = at + 220;
    const power = clamp((h.v * this.sense - 2.4) / 6.2, 0.12, 1), flat = Math.abs(h.dx) / reach;
    this.on('swing', { at: h.at, power, yaw: flat > 0.35 ? -Math.sign(h.dx) : 0,
      // Other hand held high: lob. A clear downward cut: slice.
      kind: this.armUp ? 3 : h.dy < -0.55 * reach && power > 0.3 ? 2 : 0, lift: clamp(h.vy / 3, -1.6, 2) });
  }
}

const Eye = {
  state: 'off', note: '', people: 1, bodies: [], cost: 0, fps: 0, busy: false,

  // Ask for the camera and load the tracker. Safe to call again.
  async start(people) {
    if (this.state === 'on' && this.people === people) return true;
    if (this.state === 'on') { this.people = people; this.state = 'loading'; this.worker.postMessage({ open: people }); return this.wait(); }
    if (this.state === 'loading') return this.wait();
    this.state = 'loading';
    this.people = people;
    this.note = 'Asking for the camera…';
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 }, facingMode: 'user' } });
      const v = this.video = document.createElement('video');
      v.playsInline = v.muted = true;
      v.srcObject = this.stream;
      await v.play();
      this.stream.getVideoTracks()[0].addEventListener('ended', () => this.stop('The camera was disconnected.'));
      this.note = 'Loading body tracking…';
      this.worker = new Worker('js/eye-worker.js');
      this.worker.onmessage = e => this.hear(e.data);
      this.worker.onerror = () => this.fail('Body tracking couldn’t load here. Use the Wi-Fi version for camera control.');
      this.worker.postMessage({ open: people });
      this.shoot();
      return await this.wait();
    } catch (e) {
      const n = e && e.name;
      this.fail(n === 'NotAllowedError' ? 'The camera was blocked. Allow it for this page in your browser, then choose Camera again.' : n === 'NotFoundError' ? 'No camera was found.' : n === 'NotReadableError' ? 'Another app is using the camera. Close it and try again.' : 'The camera couldn’t start.');
      return false;
    }
  },

  wait() { return new Promise(done => { const t = setInterval(() => { if (this.state !== 'loading') { clearInterval(t); done(this.state === 'on'); } }, 60); }); },
  fail(note) { this.stop(note); this.state = 'failed'; },

  stop(note = '') {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.worker) this.worker.terminate();
    this.stream = this.worker = this.video = null;
    this.busy = false;
    this.state = 'off';
    this.note = note;
    for (const b of this.bodies) if (b) b.reset();
  },

  // Send each new frame to the tracker; skip frames while it is busy, so it never falls behind.
  shoot() {
    const v = this.video;
    if (!v) return;
    const go = async (now, meta) => {
      if (this.video !== v) return;
      if (!this.busy && this.state === 'on' && v.videoWidth) {
        this.busy = true;
        // captureTime, where the browser gives it, is when the light hit the sensor.
        const at = meta && meta.captureTime ? meta.captureTime : performance.now() - 45;
        try { const frame = await createImageBitmap(v); if (this.worker) this.worker.postMessage({ frame, at }, [frame]); else frame.close(); } catch (e) { this.busy = false; }
      }
      this.next(v, go);
    };
    this.next(v, go);
  },
  next(v, go) { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go); else setTimeout(() => go(performance.now()), 33); },

  hear(d) {
    if (d.ready) { this.state = 'on'; this.how = d.how; this.note = ''; this.busy = false; return; }
    this.busy = false;
    if (d.error) { if (this.state === 'loading') this.fail('Body tracking couldn’t start here. Use the Wi-Fi version for camera control.'); this.err = d.error; return; }
    if (!d.people) return;
    const now = performance.now();
    this.cost = this.cost * 0.9 + d.cost * 0.1;
    if (this.lastAt) this.fps = this.fps * 0.9 + Math.min(120, 1000 / Math.max(1, d.at - this.lastAt)) * 0.1;
    this.lastAt = d.at;
    this.raw = d.people;
    this.match(d.people, d.at, now);
    if (this.onFrame) this.onFrame();
  },

  // Which person is which player? Player 1 stands on the left as you look at the screen.
  match(people, at, now) {
    const asp = this.video ? this.video.videoWidth / this.video.videoHeight : 4 / 3, B = this.bodies.map((b, i) => b && i).filter(i => i !== null && i !== undefined && this.bodies[i]);
    const list = people.map(P => ({ P, x: 1 - (P[J.hl][0] + P[J.hr][0]) / 2, size: Math.hypot((P[1][0] + P[2][0] - P[7][0] - P[8][0]) / 2 * asp, (P[1][1] + P[2][1] - P[7][1] - P[8][1]) / 2) }));
    this.who = people.map(() => -1);
    const give = (i, k) => { this.who[k] = i; this.bodies[i].at = list[k].x; this.bodies[i].feed(list[k].P, asp, at); };
    if (B.length === 2 && list.length >= 2) {
      const o = list.map((_, k) => k).sort((a, b) => list[b].size - list[a].size).slice(0, 2).sort((a, b) => list[a].x - list[b].x);
      give(B[0], o[0]); give(B[1], o[1]);
    } else if (B.length && list.length) {
      // Follow whoever is nearest to where that player last was; failing that, the closest person.
      const fresh = B.filter(i => at - this.bodies[i].seen < 1500 && this.bodies[i].at !== undefined);
      if (B.length === 2) { const x = list[0].x, i = fresh.length ? fresh.sort((a, b) => Math.abs(this.bodies[a].at - x) - Math.abs(this.bodies[b].at - x))[0] : x < 0.5 ? B[0] : B[1]; give(i, 0); }
      else { const i = B[0], b = this.bodies[i], k = list.map((_, j) => j).sort((p, q) => fresh.length ? Math.abs(list[p].x - b.at) - Math.abs(list[q].x - b.at) : list[q].size - list[p].size)[0]; give(i, k); }
    }
  },

  visible(i) { const b = this.bodies[i]; return this.state === 'on' && !!b && performance.now() - b.seen < 700 && b.good > 8; },

  // The little mirror in the corner: your picture, with the joints it is following.
  sketch(c, colours) {
    const v = this.video, g = c.getContext('2d'), w = c.width, h = c.height;
    g.fillStyle = '#16122b'; g.fillRect(0, 0, w, h);
    if (!v || !v.videoWidth) return;
    g.save(); g.translate(w, 0); g.scale(-1, 1); g.globalAlpha = 0.75; g.drawImage(v, 0, 0, w, h); g.globalAlpha = 1;
    (this.raw || []).forEach((P, k) => {
      const i = this.who ? this.who[k] : -1;
      if (i < 0) return;
      const b = this.bodies[i], line = (...q) => { g.beginPath(); q.forEach((j, n) => g[n ? 'lineTo' : 'moveTo'](P[j][0] * w, P[j][1] * h)); g.stroke(); };
      g.strokeStyle = colours[i]; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
      line(5, 3, 1, 2, 4, 6); line(1, 7, 8, 2);
      const r = b && b.hand > 0 ? J.wr : J.wl;
      g.fillStyle = '#d9f23a'; g.beginPath(); g.arc(P[r][0] * w, P[r][1] * h, 9, 0, 7); g.fill();
    });
    g.restore();
  }
};
