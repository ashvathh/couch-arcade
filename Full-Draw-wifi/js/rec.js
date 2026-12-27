// Joint positions and what the game made of them, never video. Saved only when you ask, to tune the game with.
const cl = (x, a, b) => Math.min(b, Math.max(a, x)), J = [0, 7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28];
// The last few minutes of joint positions and what the game made of them.
export class Recorder {
  constructor() { this.clear(); }
  clear() { this.f = []; this.ev = []; }
  frame(p, t, o, as) { const q = new Int16Array(J.length * 7); for (let i = 0; i < J.length; i++) for (let k = 0; k < 7; k++) q[i * 7 + k] = cl(Math.round(o[J[i] * 7 + k] * 8000), -32767, 32767); this.f.push([p, Math.round(t), q]); this.as = as; if (this.f.length > 9000) { this.f.splice(0, 600); const t0 = this.f[0][1]; this.ev = this.ev.filter(e => e[0] > t0); } }
  event(p, e, d) { const o = {}; for (const k in d) if (k !== 'age') o[k] = typeof d[k] === 'number' ? +d[k].toFixed(3) : d[k]; this.ev.push([Math.round((d.at || 0) * 1000), p, e, o]); }
  mark(e, d = {}) { this.ev.push([Math.round(performance.now()), 0, '*' + e, d]); }
  pack() { const n = this.f.length, L = J.length * 7, all = new Int16Array(n * L); this.f.forEach((x, i) => all.set(x[2], i * L)); const b = new Uint8Array(all.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return { joints: J, scale: 8000, aspect: this.as, times: this.f.map(x => x[1]), who: this.f.some(x => x[0]) ? this.f.map(x => x[0]) : 0, data: btoa(s), events: this.ev }; }
}
export async function saveRecording(I, b) {
  const T = I.speed || {}, r = I.rec, data = { v: 3, info: { app: 'full-draw', game: r.about, fps: Math.round(T.fps || 0), cam: Math.round(T.cam || 0), lag: Math.round(I.lag), tracker: I.delegate, ua: navigator.userAgent }, game: r.pack() }, name = `full-draw-${r.about?.id || 'game'}.json`, blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const D = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null; try { if (D) await D.save({ filename: name, data: blob }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); } if (b) b.textContent = 'Saved'; } catch (e) { if (b) b.textContent = 'Not saved'; }
}
