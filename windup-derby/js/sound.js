// All sound is made here on the fly: engines, effects, and a little clockwork
// brass band whose tunes are composed from each track's own seed.

class Sound {
  constructor() { this.ctx = null; this.on = true; this.engines = []; }

  wake() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const c = this.ctx = new C();
      this.out = c.createGain();
      this.out.gain.value = this.on ? 0.8 : 0;
      const comp = c.createDynamicsCompressor();
      this.out.connect(comp).connect(c.destination);
      this.fx = c.createGain();
      this.fx.gain.value = 0.55;
      this.fx.connect(this.out);
      this.band = c.createGain();
      this.band.gain.value = 0.2;
      this.band.connect(this.out);
      const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      if (this.tune) this.music(this.tune);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  mute() {
    this.on = !this.on;
    if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.03);
    return !this.on;
  }

  tone(f, dur, { type = 'triangle', vol = 0.3, to = f, at = 0, dest = this.fx, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const t = (at || this.ctx.currentTime), o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(dur, { vol = 0.3, f = 2000, to = f, q = 1, at = 0, dest = this.fx, type = 'bandpass' } = {}) {
    if (!this.ctx) return;
    const t = (at || this.ctx.currentTime), s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b).connect(g).connect(this.fx === dest ? this.fx : dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  play(n, v = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (n === 'move') this.tone(520, 0.07, { type: 'square', vol: 0.06 });
    if (n === 'pick') { this.tone(660, 0.1, { vol: 0.25 }); this.tone(990, 0.16, { vol: 0.25, at: t + 0.07 }); }
    if (n === 'count') { this.tone(392, 0.3, { type: 'square', vol: 0.16 }); this.tone(784, 0.25, { vol: 0.2 }); }
    if (n === 'go') { this.tone(784, 0.6, { type: 'square', vol: 0.18 }); this.tone(1568, 0.6, { vol: 0.2 }); }
    if (n === 'hop') this.tone(260, 0.12, { to: 480, vol: 0.18 });
    if (n === 'wound') { for (let i = 0; i < 3; i++) this.hiss(0.03, { f: 2200 + v * 900, vol: 0.35, q: 6, at: t + i * 0.035 }); this.tone(500 + v * 180, 0.12, { type: 'square', vol: 0.09 }); }
    if (n === 'boost') { this.hiss(0.6, { f: 500, to: 3800, vol: 0.4 }); this.tone(180, 0.5, { type: 'sawtooth', to: 620, vol: 0.12 }); }
    if (n === 'crate') [880, 1175, 1480].forEach((f, i) => this.tone(f, 0.14, { vol: 0.16, at: t + i * 0.05 }));
    if (n === 'item') { this.tone(1320, 0.18, { vol: 0.2 }); this.tone(1760, 0.25, { vol: 0.16, at: t + 0.08 }); }
    if (n === 'cork') { this.tone(300, 0.09, { type: 'square', to: 1200, vol: 0.3 }); this.hiss(0.12, { f: 1500, vol: 0.5 }); }
    if (n === 'oil') this.tone(420, 0.3, { to: 120, vol: 0.25 });
    if (n === 'bubble') this.tone(300, 0.35, { type: 'sine', to: 900, vol: 0.25 });
    if (n === 'magnet') this.tone(110, 0.8, { type: 'sawtooth', to: 220, vol: 0.12 });
    if (n === 'bell') for (let i = 0; i < 12; i++) this.tone(i % 2 ? 1900 : 2300, 0.07, { type: 'square', vol: 0.12, at: t + i * 0.05 });
    if (n === 'hit') { this.hiss(0.3, { f: 700, to: 200, vol: 0.6 }); this.tone(620, 0.7, { to: 90, vol: 0.3 }); }
    if (n === 'pop') this.tone(1500, 0.08, { to: 300, vol: 0.3 });
    if (n === 'thud') this.tone(130, 0.18, { type: 'square', to: 50, vol: 0.3 });
    if (n === 'bump') { this.tone(900, 0.05, { type: 'square', vol: 0.1 }); this.hiss(0.05, { f: 3000, vol: 0.2 }); }
    if (n === 'land') this.hiss(0.12, { f: 300, vol: 0.4 });
    if (n === 'lap') [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { vol: 0.2, at: t + i * 0.08 }));
    if (n === 'win') [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { this.tone(f, 0.28, { type: 'square', vol: 0.12, at: t + i * 0.13 }); this.tone(f / 2, 0.28, { vol: 0.2, at: t + i * 0.13 }); });
    if (n === 'out') [440, 370, 311, 220].forEach((f, i) => this.tone(f, 0.3, { type: 'square', vol: 0.12, at: t + i * 0.16 }));
  }

  // One whirring clockwork motor per player.
  motor(i, k, share) {
    if (!this.ctx) return;
    let e = this.engines[i];
    if (!e) {
      const c = this.ctx, a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      a.type = 'sawtooth';
      b.type = 'square';
      f.type = 'lowpass';
      g.gain.value = 0;
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(this.fx);
      a.start();
      b.start();
      e = this.engines[i] = { a, b, f, g };
    }
    const t = this.ctx.currentTime, v = k ? Math.abs(k.speed) / 45 : 0, hz = 48 + v * 105 + (k && k.boost > 0 ? 30 : 0) + (k && !k.grounded ? 18 : 0) + (k && k.revs > 0 && !k.started ? 40 : 0);
    e.a.frequency.setTargetAtTime(hz, t, 0.05);
    e.b.frequency.setTargetAtTime(hz * 1.507, t, 0.05);
    e.f.frequency.setTargetAtTime(260 + v * 900 + (k && k.drift ? 500 : 0), t, 0.08);
    e.g.gain.setTargetAtTime(k ? (0.05 + 0.055 * v) * share : 0, t, 0.08);
  }

  quiet() { this.engines.forEach((e, i) => this.motor(i, null, 0)); }

  // Oom-pah band: seeded chords, bass, stabs and a music-box melody.
  music(track, final) {
    clearInterval(this.timer);
    this.tune = track;
    if (!this.ctx || !track) return;
    const seed = [...track.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7), rng = makeRng(seed);
    const minor = ['canyon', 'marsh', 'foundry'].includes(track.id), scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const paths = minor ? [[0, 5, 2, 6], [0, 3, 4, 0], [5, 6, 0, 0]] : [[0, 3, 4, 0], [0, 5, 1, 4], [3, 4, 2, 5]];
    const chords = [0, 0, 1, 2].flatMap(() => paths[Math.floor(rng() * 3)]).slice(0, 16);
    const deg = d => track.root + scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
    const bar = root => {
      let d = root + [7, 9, 11][Math.floor(rng() * 3)], out = [];
      for (let s = 0; s < 8; s++) {
        if (s % 4 === 0) out.push(d = root + [7, 9, 11][Math.floor(rng() * 3)]);
        else if (rng() < 0.62) out.push(d += [-2, -1, 1, 1, 2][Math.floor(rng() * 5)]);
        else out.push(null);
      }
      return out;
    };
    const A = chords.slice(0, 4).map(bar), B = chords.slice(8, 12).map(bar);
    const song = [...A, ...A.slice(0, 3), bar(chords[3]), ...B, ...A];
    const prog = [...chords.slice(0, 4), ...chords.slice(0, 4), ...chords.slice(8, 12), ...chords.slice(0, 4)];
    const hz = m => 440 * Math.pow(2, (m - 69) / 12), step = 30 / (track.tempo * (final ? 1.14 : 1));
    let n = 0, at = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => {
      if (this.ctx.state !== 'running') { at = this.ctx.currentTime + 0.1; return; }
      if (at < this.ctx.currentTime - 0.3) at = this.ctx.currentTime + 0.05;
      while (at < this.ctx.currentTime + 0.25) {
        const b = Math.floor(n / 8) % 16, s = n % 8, c = prog[b], note = song[b][s], dest = this.band;
        if (s % 4 === 0) { this.tone(hz(deg(c + (s ? 4 : 0)) - 24), step * 1.7, { type: 'triangle', vol: 0.75, at, dest }); this.tone(110, 0.1, { type: 'sine', to: 45, vol: 0.8, at, dest }); }
        if (s % 4 === 2) { for (const d of [0, 2, 4]) this.tone(hz(deg(c + d)), step * 0.7, { type: 'square', vol: 0.085, at, dest }); this.hiss(0.08, { f: 1800, vol: 0.28, at, dest }); }
        this.hiss(0.025, { f: 7500, vol: 0.13, at, dest, type: 'highpass' });
        if (note !== null) { this.tone(hz(deg(note)), 0.42, { type: 'sine', vol: 0.4, at, dest }); this.tone(hz(deg(note)) * 3, 0.16, { type: 'sine', vol: 0.1, at, dest }); if (b >= 8) this.tone(hz(deg(note) - 12), step * 0.9, { type: 'square', vol: 0.06, at, dest }); }
        at += step;
        n++;
      }
    }, 60);
  }
}
