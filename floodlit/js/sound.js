// Everything you hear is made here: kicks, whistle, the crowd, and a terrace drum for the menus.

class Sound {
  constructor() { this.on = true; this.mood = 0.25; }

  wake() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const c = this.ctx = new C();
      this.out = c.createGain();
      this.out.gain.value = this.on ? 0.85 : 0;
      this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
      const n = this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0);
      let a = 0;
      for (let i = 0; i < d.length; i++) { a = a * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = a * 1.6; }
      // Crowd: three bands of murmur, each drifting on its own.
      this.crowd = c.createGain();
      this.crowd.gain.value = 0;
      this.crowd.connect(this.out);
      this.bands = [[320, 1.1, 0.5], [640, 1.6, 0.42], [1250, 1.8, 0.2]].map(([f, q, g], i) => {
        const s = c.createBufferSource(), b = c.createBiquadFilter(), v = c.createGain(), l = c.createOscillator(), lg = c.createGain();
        s.buffer = n; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.value = g;
        l.frequency.value = 0.13 + i * 0.09; lg.gain.value = g * 0.3;
        l.connect(lg).connect(v.gain);
        s.connect(b).connect(v).connect(this.crowd);
        s.start(0, i);
        l.start();
        return b;
      });
      if (this.wantDrum) this.drum(true);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  mute() { this.on = !this.on; if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.85 : 0, this.ctx.currentTime, 0.03); return !this.on; }

  tone(f, dur, { type = 'triangle', vol = 0.3, to = f, at = 0, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const t = at || this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(dur, { vol = 0.3, f = 2000, to = f, q = 1, at = 0, attack = 0.004 } = {}) {
    if (!this.ctx) return;
    const t = at || this.ctx.currentTime, s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = 'bandpass';
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b).connect(g).connect(this.out);
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.05);
  }

  whistle(n = 1) {
    if (!this.ctx) return;
    let t = this.ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const d = i === n - 1 ? 0.5 : 0.2, o = this.ctx.createOscillator(), l = this.ctx.createOscillator(), lg = this.ctx.createGain(), g = this.ctx.createGain();
      o.type = 'square'; o.frequency.value = 2650; l.frequency.value = 34; lg.gain.value = 190;
      l.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.055, t + 0.02); g.gain.setValueAtTime(0.055, t + d - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(this.out);
      o.start(t); l.start(t); o.stop(t + d + 0.02); l.stop(t + d + 0.02);
      t += d + 0.09;
    }
  }

  play(n, v = 1) {
    if (!this.ctx) return;
    if (n === 'move') this.tone(420, 0.06, { type: 'square', vol: 0.05 });
    if (n === 'pick') { this.tone(520, 0.1, { vol: 0.22 }); this.tone(780, 0.16, { vol: 0.22, at: this.ctx.currentTime + 0.07 }); }
    if (n === 'kick') { const p = clamp(v / 28, 0.2, 1); this.tone(150 + 60 * p, 0.09, { type: 'sine', to: 55, vol: 0.5 * p + 0.1 }); this.hiss(0.05, { f: 1500 + 1500 * p, vol: 0.3 * p }); }
    if (n === 'touch') this.tone(170, 0.05, { type: 'sine', to: 90, vol: 0.12 });
    if (n === 'bounce') this.tone(120, 0.06, { type: 'sine', to: 60, vol: Math.min(0.25, v * 0.04) });
    if (n === 'wall') { this.hiss(0.18, { f: 900, vol: Math.min(0.5, v * 0.04) }); this.tone(210, 0.12, { type: 'square', to: 120, vol: 0.06 }); }
    if (n === 'post') { this.tone(1180, 0.6, { type: 'sine', vol: 0.3 }); this.tone(1870, 0.4, { type: 'sine', vol: 0.14 }); }
    if (n === 'net') this.hiss(0.35, { f: 2600, to: 900, vol: 0.4 });
    if (n === 'glove') { this.hiss(0.08, { f: 700, vol: 0.6 }); this.tone(95, 0.1, { type: 'sine', vol: 0.35 }); }
    if (n === 'tackle') { this.hiss(0.22, { f: 500, to: 1400, vol: 0.28 }); }
    if (n === 'ooh') { this.hiss(1.3, { f: 520, to: 330, vol: 0.55, q: 2.4, attack: 0.18 }); this.hiss(1.1, { f: 980, to: 640, vol: 0.25, q: 2.5, attack: 0.18 }); }
    if (n === 'roar') { this.hiss(5, { f: 620, to: 480, vol: 1.0, q: 0.8, attack: 0.12 }); this.hiss(4.4, { f: 1300, to: 900, vol: 0.6, q: 1, attack: 0.1 }); }
    if (n === 'groan') this.hiss(1.8, { f: 380, to: 220, vol: 0.6, q: 2.2, attack: 0.25 });
  }

  // level: 0 quiet .. 1 edge of the seat
  murmur(on, level, dt) {
    if (!this.ctx) return;
    this.mood += (level - this.mood) * Math.min(1, dt * 1.6);
    this.crowd.gain.setTargetAtTime(on ? 0.1 + this.mood * 0.34 : 0, this.ctx.currentTime, 0.15);
    this.bands.forEach((b, i) => { b.frequency.value = [320, 640, 1250][i] * (1 + this.mood * 0.22); });
  }

  // Menu beat: big drum, claps, and a bass line made up on the spot.
  drum(on) {
    clearInterval(this.timer);
    this.wantDrum = on;
    if (!on || !this.ctx) return;
    let n = 0, at = this.ctx.currentTime + 0.1;
    const step = 60 / 104 / 4, line = [0, 0, 3, 5, 0, 7, 5, 3], rng = makeRng(19);
    this.timer = setInterval(() => {
      if (this.ctx.state !== 'running') { at = this.ctx.currentTime + 0.1; return; }
      if (at < this.ctx.currentTime - 0.3) at = this.ctx.currentTime + 0.05;
      while (at < this.ctx.currentTime + 0.25) {
        const s = n % 16, bar = Math.floor(n / 16);
        if ([0, 6, 8].includes(s) || (s === 14 && bar % 2)) this.tone(105, 0.22, { type: 'sine', to: 42, vol: 0.42, at });
        if ([4, 12, 13].includes(s) || (s === 15 && bar % 4 === 3)) { this.hiss(0.09, { f: 1500, vol: 0.24, q: 1.4, at }); this.hiss(0.07, { f: 1700, vol: 0.18, q: 1.4, at: at + 0.012 }); }
        if (s % 2 === 0) this.hiss(0.03, { f: 6500, vol: s % 4 ? 0.07 : 0.035, at });
        if ([0, 3, 6, 10].includes(s)) this.tone(55 * Math.pow(2, line[(bar * 2 + (s > 6 ? 1 : 0)) % 8] / 12), 0.26, { type: 'triangle', vol: 0.24, at });
        if (bar % 4 > 1 && [0, 4, 7, 10].includes(s)) this.tone(220 * Math.pow(2, [0, 3, 5, 7, 10][Math.floor(rng() * 5)] / 12), 0.2, { type: 'square', vol: 0.035, at });
        at += step;
        n++;
      }
    }, 60);
  }
}
