// Every sound is made on the fly: strings, bounces, shoes, a crowd that reacts,
// a small original menu tune, and the browser's own voice for the umpire.

class Sound {
  constructor() { this.ctx = null; this.on = true; this.voice = true; this.tune = false; }

  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.9 : 0;
    const k = c.createDynamicsCompressor(); this.out.connect(k); k.connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Applause: thousands of tiny claps baked into a loop.
    const a = this.claps = c.createBuffer(2, c.sampleRate * 3, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const q = a.getChannelData(ch); for (let i = 0; i < 1500; i++) { const at = Math.floor(Math.random() * (q.length - 900)), g = 0.05 + Math.random() * 0.16, f = 0.25 + Math.random() * 0.5; let l = 0; for (let j = 0; j < 800; j++) { l += ((Math.random() * 2 - 1) - l) * f; q[at + j] += l * g * Math.exp(-j / 110); } } }
    // A steady murmur
    const m = c.createBufferSource(), f = c.createBiquadFilter(), g = this.murmur = c.createGain();
    m.buffer = n; m.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7; g.gain.value = 0.0;
    m.connect(f); f.connect(g); g.connect(this.out); m.start();
  }

  mute() { this.on = !this.on; if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, 0.03); if (!this.on && window.speechSynthesis) speechSynthesis.cancel(); return !this.on; }

  puff(o) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (o.wait || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null;
    s.buffer = o.buf || this.noise; s.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d); f.Q.value = o.q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(f); f.connect(g); if (p) { p.pan.value = clamp(o.pan || 0, -0.8, 0.8); g.connect(p); p.connect(this.out); } else g.connect(this.out);
    s.start(t, Math.random() * 1.5); s.stop(t + o.d + 0.05);
  }

  tone(o) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (o.wait || 0), s = c.createOscillator(), g = c.createGain();
    s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(g); g.connect(this.out); s.start(t); s.stop(t + o.d + 0.05);
  }

  strings(power, q, pan, far) {
    const v = (0.35 + power * 0.65) * (far ? 0.5 : 1);
    this.tone({ f: 540 + power * 160, f2: 250, d: 0.075, v: 0.5 * v });
    this.tone({ f: 1250, f2: 700, d: 0.03, v: 0.16 * v, type: 'triangle' });
    this.puff({ f: q < 0.45 ? 900 : 2300, f2: 700, d: 0.05, v: 0.55 * v, q: 0.8, pan });
    // A mishit rattles the frame.
    if (q < 0.4) this.tone({ f: 185, f2: 150, d: 0.12, v: 0.28 * v, type: 'square' });
  }
  bounce(v, pan, far) { const k = clamp(v / 30, 0.15, 1) * (far ? 0.5 : 1); this.tone({ f: 230, f2: 95, d: 0.09, v: 0.4 * k }); this.puff({ f: 700, d: 0.035, v: 0.22 * k, pan }); }
  netted() { this.puff({ f: 480, f2: 240, d: 0.2, v: 0.35 }); }
  cord() { this.tone({ f: 880, f2: 640, d: 0.09, v: 0.25, type: 'triangle' }); this.puff({ f: 1500, d: 0.05, v: 0.2 }); }
  wall() { this.puff({ f: 190, d: 0.13, v: 0.4 }); }
  whoosh(p = 0.5) { this.puff({ f: 500, f2: 1700, d: 0.17, v: 0.10 + p * 0.1, a: 0.06, q: 1.6 }); }
  shoe(kind, pan) { if (kind === 'squeak') this.tone({ f: 1500 + Math.random() * 900, f2: 1150, d: 0.07, v: 0.045, type: 'sawtooth' }); else this.puff({ f: kind === 'slide' ? 1900 : 600, f2: 900, d: kind === 'slide' ? 0.3 : 0.1, v: 0.09, a: 0.02, pan }); }

  clap(level, len = 2.2) {
    this.puff({ buf: this.claps, type: 'highpass', f: 500, d: len, v: 0.55 * level, a: 0.18, q: 0.3 });
    if (level > 0.7) { this.puff({ f: 900, f2: 700, d: len * 0.75, v: 0.16 * level, a: 0.25, q: 1.4 }); this.puff({ f: 1500, f2: 1150, d: len * 0.6, v: 0.08 * level, a: 0.2, q: 3 }); }
  }
  ooh() { this.puff({ f: 520, f2: 330, d: 1.0, v: 0.22, a: 0.15, q: 3.4 }); this.puff({ f: 860, f2: 560, d: 0.9, v: 0.1, a: 0.16, q: 5 }); }
  hush(on) { if (this.ctx) this.murmur.gain.setTargetAtTime(on ? 0.012 : 0.05, this.ctx.currentTime, 0.5); }
  tick(up) { this.tone({ f: up ? 740 : 560, d: 0.06, v: 0.12, type: 'triangle' }); }
  ok() { [523, 784].forEach((f, i) => this.tone({ f, d: 0.16, v: 0.13, type: 'triangle', wait: i * 0.07 })); }
  fanfare() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { this.tone({ f, d: 0.42, v: 0.13, type: 'triangle', wait: i * 0.14 }); this.tone({ f: f / 2, d: 0.42, v: 0.08, wait: i * 0.14 }); }); }

  say(text) {
    if (!this.on || !this.voice || !text || !window.speechSynthesis) return;
    try { const u = new SpeechSynthesisUtterance(text); u.rate = 1.0; u.pitch = 0.95; u.volume = 0.9; const v = speechSynthesis.getVoices().find(q => /en[-_]GB/i.test(q.lang)) || speechSynthesis.getVoices().find(q => /^en/i.test(q.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) { /* silent umpire */ }
  }

  // An easy-going marimba loop for the menus, composed for this game.
  music(on) {
    if (on === this.tune) return;
    this.tune = on;
    clearInterval(this.loop);
    if (!on) return;
    let i = 0;
    const bass = [98, 98, 131, 131, 110, 110, 147, 147], chord = [[392, 494, 587], [392, 494, 659], [330, 392, 523], [349, 440, 523], [330, 440, 523], [392, 440, 523], [370, 440, 587], [349, 440, 587]], pat = [0, 2, 1, 2, 0, 1, 2, 1];
    this.loop = setInterval(() => {
      if (!this.ctx || document.hidden || !this.on) return;
      const bar = Math.floor(i / 8) % 8, s = i % 8;
      if (s === 0 || s === 5) this.tone({ f: bass[bar], d: 0.5, v: 0.14 });
      if (s !== 3 && s !== 6) { const f = chord[bar][pat[s]] * (s === 4 && bar % 2 ? 2 : 1); this.tone({ f, d: 0.32, v: 0.05 }); this.tone({ f: f * 4, d: 0.07, v: 0.012 }); }
      if (s % 2) this.puff({ type: 'highpass', f: 6500, d: 0.035, v: 0.022 });
      i++;
    }, 205);
  }
}
