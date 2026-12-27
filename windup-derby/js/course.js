// Course geometry: the centre line, terrain heights, and "where am I on the lap".
// No drawing here, so the whole race can also be simulated without a screen.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise2(x, z) {
  const h = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b);
}

class Course {
  constructor(track) {
    this.track = track;
    this.hw = track.hw;
    this.wall = track.hw + 11;      // how far from the centre line a kart may stray
    this.buildLine();
    this.buildTerrain();
    this.pads = track.pads.map(([at, lat]) => ({ i: this.idx(at), lat, w: 2.6, len: 7 }));
    this.ramps = track.ramps.map(([at, lat]) => ({ i: this.idx(at), lat, w: 4.4, len: 7, h: 1.9 }));
  }

  idx(at) { return Math.round(at * this.N) % this.N; }

  buildLine() {
    const curve = new THREE.CatmullRomCurve3(this.track.pts.map(p => new THREE.Vector3(p[0], p[2], p[1])), true, 'centripetal');
    curve.arcLengthDivisions = 1500;
    let pts = curve.getSpacedPoints(600).slice(0, 600);
    // Rolling average: opens out any corner that is tighter than a kart can take.
    const tightest = q => {
      let m = 0;
      for (let i = 0; i < 600; i++) {
        const a = q[(i + 594) % 600], b = q[i], c = q[(i + 6) % 600];
        const turn = wrapPi(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z));
        m = Math.max(m, Math.abs(turn) / Math.hypot(c.x - b.x, c.z - b.z));
      }
      return 1 / m;
    };
    for (let pass = 0; pass < 12 && (pass < 2 || tightest(pts) < 20); pass++) {
      pts = pts.map((_, i) => {
        const v = new THREE.Vector3();
        for (let k = -7; k <= 7; k++) v.add(pts[(i + k + 600) % 600]);
        return v.multiplyScalar(1 / 15);
      });
    }
    const even = new THREE.CatmullRomCurve3(pts, true);
    even.arcLengthDivisions = 3000;
    this.N = Math.round(even.getLength() / 2);
    this.ds = even.getLength() / this.N;
    this.P = even.getSpacedPoints(this.N).slice(0, this.N);
    this.T = [];
    this.R = [];
    this.H = [];
    this.K = [];
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const a = this.P[(i - 1 + N) % N], b = this.P[(i + 1) % N];
      const t = new THREE.Vector3().subVectors(b, a).normalize();
      const flat = Math.hypot(t.x, t.z);
      this.T.push(t);
      this.R.push(new THREE.Vector3(-t.z / flat, 0, t.x / flat));
      this.H.push(Math.atan2(t.x, t.z));
    }
    // Curvature, signed: positive bends right.
    for (let i = 0; i < N; i++) {
      this.K.push(-wrapPi(this.H[(i + 3) % N] - this.H[(i - 3 + N) % N]) / (6 * this.ds));
    }
    const xs = this.P.map(p => p.x), zs = this.P.map(p => p.z);
    this.box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  }

  distToLine(x, z) {
    let best = 1e9;
    for (let i = 0; i < this.N; i += 2) {
      const dx = this.P[i].x - x, dz = this.P[i].z - z, d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  buildTerrain() {
    const M = 190, G = this.G = 124;
    this.x0 = this.box.x0 - M;
    this.z0 = this.box.z0 - M;
    this.sx = (this.box.x1 - this.box.x0 + 2 * M) / (G - 1);
    this.sz = (this.box.z1 - this.box.z0 + 2 * M) / (G - 1);
    this.hgt = new Float32Array(G * G);
    this.dist = new Float32Array(G * G);
    const kind = this.track.id;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const x = this.x0 + i * this.sx, z = this.z0 + j * this.sz;
        let best = 1e9, sw = 0, sh = 0;
        for (let k = 0; k < this.N; k += 3) {
          const p = this.P[k], dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
          if (d2 < best) best = d2;
          const w = 1 / (d2 * d2 + 1);
          sw += w;
          sh += w * p.y;
        }
        const d = Math.sqrt(best), road = sh / sw;
        const edge = Math.min(i, G - 1 - i, j, G - 1 - j) / (G - 1);
        const far = smooth(this.hw + 12, this.hw + 62, d);
        let wild;
        if (kind === 'coast') {
          wild = 3 + 11 * noise2(x / 58, z / 58) + 3 * noise2(x / 19, z / 19);
          wild = lerp(-7, wild, smooth(0.07, 0.26, edge));
        } else if (kind === 'canyon') {
          const n = noise2(x / 64 + 7, z / 64);
          wild = 5 + 30 * smooth(0.45, 0.62, n) + 14 * smooth(0.66, 0.78, n) + 3 * noise2(x / 14, z / 14);
        } else {
          const [base, tall, wide, pow] = { frost: [2, 22, 60, 1.6], toybox: [2, 7, 70, 1], marsh: [-3.4, 10, 34, 1.3], picnic: [2, 17, 55, 1.2],
            moon: [2, 24, 58, 1.7], foundry: [-4, 24, 46, 1.4] }[kind];
          wild = base + tall * Math.pow(noise2(x / wide + 3, z / wide), pow) + 2 * noise2(x / 17, z / 17);
        }
        if (kind !== 'coast') wild = lerp(kind === 'marsh' || kind === 'foundry' ? -3 : -1, wild, smooth(0, 0.12, edge));
        this.hgt[j * G + i] = lerp(road - 0.35, wild, far);
        this.dist[j * G + i] = d;
      }
    }
  }

  terrain(x, z) {
    const G = this.G;
    const u = clamp((x - this.x0) / this.sx, 0, G - 1.001), v = clamp((z - this.z0) / this.sz, 0, G - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = this.hgt;
    return lerp(lerp(h[j * G + i], h[j * G + i + 1], a), lerp(h[(j + 1) * G + i], h[(j + 1) * G + i + 1], a), b);
  }

  // Nearest place on the centre line. hint = last known index, or -1 to search it all.
  project(x, z, hint, out) {
    const N = this.N;
    let best = 1e18, bi = 0;
    const from = hint < 0 ? 0 : -14, to = hint < 0 ? N : 15;
    for (let k = from; k < to; k++) {
      const i = hint < 0 ? k : (hint + k + N) % N;
      const p = this.P[i], dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    const p = this.P[bi], t = this.T[bi], r = this.R[bi];
    const dx = x - p.x, dz = z - p.z;
    out.i = bi;
    out.along = clamp((dx * t.x + dz * t.z) / this.ds, -0.5, 0.5);
    out.lat = dx * r.x + dz * r.z;
    out.dist = Math.sqrt(best);
    const nb = this.P[(bi + (out.along > 0 ? 1 : N - 1)) % N];
    out.y = lerp(p.y, nb.y, Math.abs(out.along));
    return out;
  }

  // Ground height at a point that has already been projected.
  ground(x, z, pr) {
    const off = smooth(this.hw + 1, this.hw + 7, Math.abs(pr.lat));
    let y = off <= 0 ? pr.y : lerp(pr.y, this.terrain(x, z), off);
    for (const r of this.ramps) {
      let s = (pr.i + pr.along - r.i);
      if (s > this.N / 2) s -= this.N;
      if (s < -this.N / 2) s += this.N;
      s *= this.ds;
      if (s >= 0 && s <= r.len && Math.abs(pr.lat - r.lat) < r.w) y += r.h * s / r.len;
    }
    return y;
  }

  at(i, lat) {
    i = ((i % this.N) + this.N) % this.N;
    const p = this.P[Math.floor(i)], r = this.R[Math.floor(i)];
    return { x: p.x + r.x * lat, y: p.y, z: p.z + r.z * lat, h: this.H[Math.floor(i)] };
  }
}
