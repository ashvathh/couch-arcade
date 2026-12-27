// Runs the pose model off the main thread. Also loaded as a plain script when workers are unavailable.
var PoseEngine = (function () {
  const G = typeof self !== 'undefined' ? self : window;
  const inWorker = typeof document === 'undefined';
  // The model bundle is a stored (uncompressed), 4-byte aligned zip of two networks.
  function crc(u) { let t = crc.t; if (!t) { t = crc.t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } } let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function bundle(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0; const push = u => { parts.push(u); off += u.length; };
    for (const f of files) {
      const n = enc.encode(f.name), pad = (4 - (off + 30 + n.length) % 4) % 4, c = crc(f.data), h = new DataView(new ArrayBuffer(30)), at = off;
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 10, true); h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, n.length, true); h.setUint16(28, pad, true);
      push(new Uint8Array(h.buffer)); push(n); push(new Uint8Array(pad)); push(f.data);
      const d = new DataView(new ArrayBuffer(46)); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 10, true); d.setUint16(6, 10, true); d.setUint32(16, c, true); d.setUint32(20, f.data.length, true); d.setUint32(24, f.data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, at, true); cen.push(new Uint8Array(d.buffer), n);
    }
    const cs = off; cen.forEach(push); const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, off - cs, true); e.setUint32(16, cs, true); push(new Uint8Array(e.buffer));
    const out = new Uint8Array(off); let p = 0; for (const u of parts) { out.set(u, p); p += u.length; } return out;
  }
  const loadLib = base => inWorker ? (G.exports = {}, importScripts(base + 'vision_bundle.js'), G.exports) : new Promise((ok, no) => { G.exports = {}; const s = document.createElement('script'); s.src = base + 'vision_bundle.js'; s.onload = () => ok(G.exports); s.onerror = no; document.head.append(s); });
  let lm = null, last = 0, make = null, num = 1;
  return {
    async init(base, delegate, note) {
      const net = async n => { const r = await fetch(base + n + '.json'); if (!r.ok) throw new Error('model file missing'); const j = await r.json(); note && note(n); const b = atob(j.b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return { name: j.name, data: u }; };
      const [lib, a, b] = await Promise.all([loadLib(base), net('pose_detector'), net('pose_landmarks_detector')]);
      const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' }, model = bundle([a, b]);
      make = d => lib.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model.slice(), delegate: d }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .4 });
      try { lm = await make(delegate); return delegate; } catch (e) { if (delegate === 'CPU') throw e; lm = await make('CPU'); return 'CPU'; }
    },
    people(n) { num = n; return lm && lm.setOptions({ numPoses: n }); },
    async use(d) { const old = lm; try { lm = await make(d); if (num > 1) await lm.setOptions({ numPoses: num }); old && old.close(); return d; } catch (e) { lm = old; return 'GPU'; } },
    detect(img, ts) {
      if (ts <= last) ts = last + 1; last = ts; const r = lm.detectForVideo(img, ts); let out = null;
      const N = r.landmarks ? r.landmarks.length : 0; if (N) { out = new Float32Array(N * 33 * 7); for (let k = 0; k < N; k++) { const a = r.landmarks[k], w = r.worldLandmarks[k], o = k * 33 * 7; for (let i = 0; i < 33; i++) { out[o + i * 7] = a[i].x; out[o + i * 7 + 1] = a[i].y; out[o + i * 7 + 2] = a[i].z; out[o + i * 7 + 3] = w[i].x; out[o + i * 7 + 4] = w[i].y; out[o + i * 7 + 5] = w[i].z; out[o + i * 7 + 6] = a[i].visibility; } } }
      r.close && r.close(); return out;
    }
  };
})();
if (typeof document === 'undefined') {
  // Camera pictures straight from the track, so a busy page can't hold them up. `at` is when each was taken, on the clock every thread shares.
  const follow = async readable => {
    const rd = readable.getReader(); let off = Infinity, n = 0;
    for (;;) {
      const { value: f, done } = await rd.read(); if (done) return; const now = performance.timeOrigin + performance.now(), ts = f.timestamp / 1000; if (n++ % 90 === 0) off = Infinity; off = Math.min(off + .02, now - ts); if (Math.abs(now - ts - off) > 400) off = now - ts;
      const t0 = performance.now(); let o = null, err; try { o = PoseEngine.detect(f, Math.round(ts + off - performance.timeOrigin)); } catch (x) { err = String(x); } f.close();
      const sent = performance.now(); postMessage({ t: 'pose', o, sent, age: performance.timeOrigin + sent - (ts + off - 35), ms: performance.now() - t0, err }, o ? [o.buffer] : []); await new Promise(r => setTimeout(r));
    }
  };
  self.onmessage = async e => {
    const m = e.data;
    if (m.t === 'init') { try { const d = await PoseEngine.init(m.base, m.delegate, n => postMessage({ t: 'note', n })); postMessage({ t: 'ready', d }); } catch (err) { postMessage({ t: 'fail', msg: String(err && err.message || err) }); } }
    else if (m.t === 'people') { try { await PoseEngine.people(m.n); } catch (err) { postMessage({ t: 'note', n: String(err) }); } }
    else if (m.t === 'stream') follow(m.readable).catch(err => postMessage({ t: 'note', n: String(err) }));
    else if (m.t === 'use') postMessage({ t: 'using', d: await PoseEngine.use(m.d) });
    else if (m.t === 'frame') { const t0 = performance.now(); let o = null, err; try { o = PoseEngine.detect(m.img, m.ts); } catch (x) { err = String(x); } m.img.close && m.img.close(); postMessage({ t: 'pose', o, ts: m.ts, ms: performance.now() - t0, err }, o ? [o.buffer] : []); }
  };
}
