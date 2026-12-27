// Turns a Course into a 3D scene: sky, ground, road, scenery, crates, hazards.

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  return t;
}

function shade(hex, k) {
  const c = new THREE.Color(hex);
  return '#' + (k > 0 ? c.lerp(new THREE.Color('#ffffff'), k) : c.lerp(new THREE.Color('#000000'), -k)).getHexString();
}

// The whole road is one strip: kerb, surface, centre line, kerb.
function roadTexture(track) {
  const p = track.pal, rng = makeRng(9);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = p.road;
    g.fillRect(0, 0, w, h);
    if (track.id === 'marsh') {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = shade(p.road, (rng() - 0.5) * 0.3);
        g.fillRect(0, i * 32, w, 30);
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.fillRect(0, i * 32 + 30, w, 2);
      }
    } else if (track.id === 'foundry') {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        g.fillStyle = shade(p.road, (rng() - 0.5) * 0.18);
        g.fillRect(i * 128 + 1, j * 128 + 1, 126, 126);
        g.fillStyle = 'rgba(0,0,0,.3)';
        for (const [x, y] of [[12, 12], [114, 12], [12, 114], [114, 114]]) { g.beginPath(); g.arc(i * 128 + x, j * 128 + y, 4, 0, 7); g.fill(); }
      }
    } else if (track.id === 'picnic') {
      g.strokeStyle = shade(p.road, -0.14);
      g.lineWidth = 7;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    } else if (track.id === 'toybox') {
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if ((i + j) % 2) { g.fillStyle = shade(p.road, 0.07); g.fillRect(i * 64, j * 64, 64, 64); }
    } else {
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.08)';
        g.fillRect(rng() * w, rng() * h, 3 + rng() * 4, 3 + rng() * 12);
      }
    }
    g.fillStyle = 'rgba(0,0,0,.10)';
    g.fillRect(w * 0.24, 0, w * 0.1, h);
    g.fillRect(w * 0.66, 0, w * 0.1, h);
    g.fillStyle = p.roadLine;
    g.fillRect(w / 2 - 6, h * 0.05, 12, h * 0.4);
    g.fillRect(w / 2 - 6, h * 0.55, 12, h * 0.4);
    const k = w * 0.055;
    g.fillRect(k, 0, 6, h);
    g.fillRect(w - k - 6, 0, 6, h);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = p.curb[i % 2];
      g.fillRect(0, i * h / 8, k, h / 8);
      g.fillRect(w - k, i * h / 8, k, h / 8);
    }
  });
}

const chevrons = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#0d7c7c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ffe26a';
  g.lineWidth = 26;
  g.lineJoin = 'miter';
  for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(10, i * 64 + 58); g.lineTo(w / 2, i * 64 + 14); g.lineTo(w - 10, i * 64 + 58); g.stroke(); }
});

const FRUIT = ['#e23d28', '#f5b21a', '#0d7c7c', '#6b3f8f', '#4f9d3a', '#f291a8', '#2c5aa8'];

// Scenery. Each entry: parts, how many, distance from the road edge, scale range.
// glow parts are drawn unlit so they shine at night.
function sceneryFor(id) {
  const stripes = (r, h, y, a, b, n = 10) => Array.from({ length: n }, (_, i) =>
    [place(new THREE.ConeGeometry(r, h, 3, 1, false, i / n * Math.PI * 2, Math.PI * 2 / n), 0, y, 0), i % 2 ? a : b]);
  const stall = (a, b) => [[box(5, 0.3, 3, 0, 1.6, 0), '#8a5a34'], [box(4.8, 1.5, 0.2, 0, 0.8, 1.4), a], [box(0.2, 4.4, 0.2, -2.4, 2.2, -1.4), '#fff3d6'], [box(0.2, 4.4, 0.2, 2.4, 2.2, -1.4), '#fff3d6'],
    [box(0.2, 3.8, 0.2, -2.4, 1.9, 1.4), '#fff3d6'], [box(0.2, 3.8, 0.2, 2.4, 1.9, 1.4), '#fff3d6'],
    ...Array.from({ length: 6 }, (_, i) => [box(0.95, 0.14, 4, -2.37 + i * 0.95, 4.2, 0, 0.17), i % 2 ? a : b])];
  const tree = (leaf, dots) => [[cyl(0.35, 0.5, 3, 8, 0, 1.5, 0), '#8a5a34'], [ball(2.1, 12, 0, 4.2, 0), leaf], [ball(1.5, 10, 1.1, 3.6, 0.5), leaf], [ball(1.4, 10, -1.1, 3.7, -0.4), shade(leaf, 0.12)],
    ...(dots ? [[1.6, 4.9, 1.2], [-1.2, 4.6, 1.4], [0.2, 5.9, 1.1], [2.2, 3.7, 1.5], [-1.9, 3.8, 0.9], [0.4, 3.6, 2.1], [-0.6, 4.8, -2]].map(q => [ball(0.36, 8, ...q), dots]) : [])];
  const post = (y, c) => [[cyl(0.12, 0.18, y, 6, 0, y / 2, 0), c], [cyl(0.4, 0.5, 0.3, 8, 0, 0.15, 0), c]];
  const S = {
    coast: [
      { parts: tree('#4f9d3a', '#f28a1d'), n: 95, d: [6, 70], s: [0.8, 1.5] },
      { parts: [...stripes(2.6, 1.1, 3.9, '#e23d28', '#fff3d6'), [cyl(0.08, 0.08, 4, 6, 0, 2, 0), '#fff3d6'], [slab(1.3, 3, 0.25, 0.2, 1.8, 0.2, 0.6), '#0d7c7c']], n: 26, d: [3, 26], s: [0.9, 1.2] },
      { parts: stall('#0d7c7c', '#fff3d6'), n: 9, d: [4, 12], s: [1.1, 1.4], face: true },
      { parts: [[place(new THREE.TorusGeometry(5, 0.9, 10, 30, Math.PI)), '#f28a1d'], [place(new THREE.CircleGeometry(4.6, 30, 0, Math.PI), 0, 0, 0.1), '#ffc85e'], [place(new THREE.CircleGeometry(4.6, 30, 0, Math.PI), 0, 0, -0.1, 0, Math.PI), '#ffc85e'],
        ...[1, 2, 3, 4, 5].map(i => [box(0.22, 4.4, 0.4, Math.cos(i * Math.PI / 6) * 2.3, Math.sin(i * Math.PI / 6) * 2.3, 0, 0, 0, i * Math.PI / 6 - Math.PI / 2), '#fff3d6'])], n: 8, d: [6, 20], s: [1, 1.9], face: true },
      { parts: [[cyl(2.2, 3.2, 14, 16, 0, 7, 0), '#fff3d6'], [cyl(2.75, 2.95, 3, 16, 0, 4.4, 0), '#e23d28'], [cyl(2.36, 2.56, 3, 16, 0, 10.6, 0), '#e23d28'], [cyl(3, 3, 0.4, 16, 0, 14.2, 0), '#1d2433'], [cyl(1.5, 1.5, 2.4, 12, 0, 15.6, 0), '#ffe7a8'], [cyl(0, 2.2, 1.8, 16, 0, 17.6, 0), '#e23d28']], n: 2, d: [14, 40], s: [1.2, 1.6] }
    ],
    canyon: [
      { parts: [[cog(4, 14, 1), '#d9a441']], n: 34, d: [5, 60], s: [0.7, 2.6], sink: 0.4, tilt: 0.4 },
      { parts: [[cog(3, 10, 0.8), '#0d7c7c']], n: 22, d: [4, 50], s: [0.7, 1.8], sink: 0.4, tilt: 0.5 },
      { parts: [[cyl(0.7, 0.8, 4.4, 10, 0, 2.2, 0), '#4f9d3a'], [ball(0.7, 10, 0, 4.4, 0), '#4f9d3a'], [cyl(0.4, 0.4, 1.5, 8, 1.1, 2.4, 0, 0, 0, Math.PI / 2), '#4f9d3a'], [cyl(0.4, 0.4, 1.7, 8, 1.8, 3.1, 0), '#4f9d3a'], [ball(0.4, 8, 1.8, 4, 0), '#f291a8'], [ball(0.3, 8, 0, 5.1, 0), '#f5b21a']], n: 60, d: [3, 60], s: [0.8, 1.6] },
      { parts: [[box(3.2, 8, 2.4, 0, 4, 0), '#5a2f24'], [box(3.8, 0.7, 3, 0, 0.35, 0), '#3d1f1a'], [cyl(0, 2.9, 2, 4, 0, 9, 0, 0, Math.PI / 4), '#0d7c7c'], [cyl(1.3, 1.3, 0.2, 24, 0, 6, 1.25, Math.PI / 2), '#fff3d6'], [box(0.14, 0.9, 0.1, 0, 6.4, 1.4), '#1d2433'], [box(0.7, 0.14, 0.1, 0.3, 6, 1.4), '#1d2433'], [box(1.4, 2.6, 0.1, 0, 2.7, 1.22), '#ffc85e'], [cyl(0.45, 0.45, 0.14, 16, 0, 2, 1.32, Math.PI / 2), '#d9a441']], n: 14, d: [4, 24], s: [1, 1.7], face: true }
    ],
    frost: [
      { parts: [[cyl(0.4, 0.5, 1.6, 8, 0, 0.8, 0), '#5a3a28'], [cyl(0, 2.4, 3, 10, 0, 2.8, 0), '#2f6f6a'], [cyl(0, 1.9, 2.6, 10, 0, 4.4, 0), '#3b817a'], [cyl(0, 1.3, 2.2, 10, 0, 5.9, 0), '#f7fbff']],
        glow: [[ball(0.17, 6, 1.7, 2.3, 1.1), '#ffd76a'], [ball(0.17, 6, -1.6, 2.5, 1.1), '#ff5d73'], [ball(0.17, 6, 0.2, 3.9, 1.6), '#8ff0ff'], [ball(0.17, 6, 1.1, 5.1, 0.4), '#ffd76a'], [ball(0.17, 6, -1, 4.1, -1.2), '#ff5d73'], [ball(0.24, 8, 0, 7.1, 0), '#fff2a8']], n: 120, d: [4, 80], s: [0.8, 1.9] },
      { parts: stall('#ff5d73', '#ffffff'), glow: [[ball(0.3, 8, -1.6, 3.5, 1.9), '#ffd76a'], [ball(0.3, 8, 0, 3.5, 1.9), '#ffd76a'], [ball(0.3, 8, 1.6, 3.5, 1.9), '#ffd76a']], n: 18, d: [3, 9], s: [1.1, 1.4], face: true },
      { parts: post(5, '#1d2433'), glow: [[ball(0.55, 10, 0, 5.4, 0), '#ffe39a']], n: 40, d: [1.5, 4], s: [1, 1] },
      { parts: [[cyl(0, 0.9, 5, 6, 0, 2.5, 0), '#a8e6ff'], [cyl(0, 0.6, 3.4, 6, 1, 1.6, 0.3, 0, 0, -0.35), '#c9f1ff'], [cyl(0, 0.6, 3, 6, -0.9, 1.4, 0.2, 0, 0, 0.4), '#8fd6f5']], n: 34, d: [6, 50], s: [0.8, 2] }
    ],
    toybox: [
      ...FRUIT.slice(0, 5).map(c => ({ parts: [[box(4, 4, 4, 0, 2, 0), c], [box(3, 3, 4.12, 0, 2, 0), '#fff3d6'], [box(4.12, 3, 3, 0, 2, 0), '#fff3d6'], [cyl(0.95, 0.95, 4.3, 5, 0, 2, 0, Math.PI / 2), c], [cyl(0.95, 0.95, 4.3, 3, 0, 2, 0, 0, 0, Math.PI / 2), c]], n: 17, d: [3, 55], s: [0.8, 1.9] })),
      { parts: [[cyl(0.9, 0.9, 13, 6, 0, 6.5, 0), '#f5b21a'], [cyl(0.95, 0.95, 1.2, 6, 0, 0.6, 0), '#f291a8'], [cyl(0.3, 0.9, 1.7, 6, 0, 13.8, 0), '#f3d9a8'], [cyl(0, 0.3, 0.7, 6, 0, 15, 0), '#1d2433']], n: 26, d: [4, 45], s: [0.8, 1.4], tilt: 0.12 },
      { parts: [[cyl(0.4, 0.4, 9, 8, 0, 4.5, 0), '#fff3d6'], ...FRUIT.slice(0, 5).map((c, i) => [ring(2.9 - i * 0.42, 0.85, 20, 0, 0.9 + i * 1.6, 0, Math.PI / 2), c]), [ball(0.9, 12, 0, 9.2, 0), '#e23d28']], n: 14, d: [5, 40], s: [0.9, 1.6] },
      { parts: [0, 1, 2, 3, 4].flatMap(i => [[box(2, 4, 0.7, 0, 2, i * 2.2), '#23252f'], [ball(0.25, 6, 0.4, 2.9, i * 2.2 + 0.32), '#ffffff'], [ball(0.25, 6, -0.4, 1.1, i * 2.2 + 0.32), '#ffffff']]), n: 14, d: [4, 30], s: [0.9, 1.3] }
    ],
    marsh: [
      ...[['#e23d28', '#ffb08a'], ['#6b3f8f', '#d79bff'], ['#0d7c7c', '#8ff7de']].map(([a, b]) => ({
        parts: [[cyl(0.5, 0.8, 4, 10, 0, 2, 0), '#f2e4c4'], [place(new THREE.SphereGeometry(2.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 3.5, 0, 0, 0, 0, 1, 0.9, 1), a]],
        glow: [[cyl(2.3, 1.4, 0.2, 16, 0, 3.45, 0), b], [ball(0.36, 8, 1.2, 5.3, 1), b], [ball(0.3, 8, -1.3, 5.1, 0.8), b], [ball(0.3, 8, 0.1, 5.5, -1.2), b]], n: 32, d: [4, 60], s: [0.6, 2.4] })),
      { parts: [...post(5.4, '#3a2a22'), [box(1.8, 0.16, 0.16, 0.8, 5.3, 0), '#3a2a22']], glow: [[ball(0.62, 10, 1.5, 4.4, 0, 0, 0, 0, 1, 1.25, 1), '#ffcf6a']], n: 44, d: [1.2, 3], s: [1, 1] },
      { parts: [[cyl(0.06, 0.1, 4, 5, 0, 2, 0, 0.1), '#5f9a4a'], [cyl(0.06, 0.1, 3.4, 5, 0.5, 1.7, 0.2, -0.1, 0, 0.1), '#5f9a4a'], [cyl(0.2, 0.2, 1, 6, 0.2, 4.1, 0), '#7a4a2a'], [cyl(0.2, 0.2, 0.9, 6, 0.4, 3.4, 0.05), '#7a4a2a']], n: 110, d: [3, 50], s: [0.8, 1.6] },
      { parts: [[cyl(2, 2, 0.12, 18), '#4fa35c'], [ball(0.5, 8, 0.4, 0.4, 0, 0, 0, 0, 1, 0.8, 1), '#f7a6c4']], n: 90, d: [10, 90], s: [0.8, 2], float: 0.12 }
    ],
    picnic: [
      ...[['#f291a8', '#fff3d6'], ['#8a5a34', '#f7cf2e'], ['#6b3f8f', '#ffd9ec']].map(([a, b]) => ({ parts: [[cyl(2.1, 1.5, 2.4, 14, 0, 1.2, 0), a], [ball(2.2, 16, 0, 2.7, 0, 0, 0, 0, 1, 0.62, 1), b], [ball(1.5, 14, 0, 3.7, 0, 0, 0, 0, 1, 0.62, 1), b], [ball(0.5, 10, 0, 4.8, 0), '#e23d28']], n: 14, d: [4, 50], s: [0.9, 2.3] })),
      { parts: [[cyl(2.3, 1.4, 2.8, 20, 0, 1.6, 0), '#ffffff'], [cyl(2.34, 2.2, 0.5, 20, 0, 2.6, 0), '#2c5aa8'], [cyl(2, 2, 0.1, 20, 0, 3, 0), '#8a4a24'], [ring(0.9, 0.22, 16, 2.5, 1.7, 0), '#ffffff'], [cyl(3.4, 2.4, 0.3, 24, 0, 0.15, 0), '#ffffff']], n: 16, d: [5, 40], s: [1, 2] },
      { parts: [[ball(1.4, 12, 0, 1.5, 0, 0, 0, 0, 1, 1.25, 1), '#e0263a'], [cyl(0, 1.2, 0.6, 6, 0, 3.1, 0), '#4f9d3a'], ...Array.from({ length: 14 }, (_, i) => [ball(0.09, 5, Math.cos(i * 2.4) * 1.25, 1 + (i % 5) * 0.32, Math.sin(i * 2.4) * 1.25), '#ffe7a8'])], n: 50, d: [3, 55], s: [0.7, 1.6], tilt: 0.3 },
      { parts: [[cyl(0.12, 0.12, 4, 6, 0, 2, 0), '#4f9d3a'], ...Array.from({ length: 8 }, (_, i) => [ball(0.55, 8, Math.cos(i * 0.785) * 0.95, 4.1, Math.sin(i * 0.785) * 0.95, 0, 0, 0, 1, 0.35, 1), '#ffffff']), [ball(0.55, 10, 0, 4.2, 0, 0, 0, 0, 1, 0.6, 1), '#f5b21a']], n: 120, d: [2, 60], s: [0.7, 1.5] },
      { parts: ['#f291a8', '#9fd6b0', '#f7cf2e'].flatMap((c, i) => [[cyl(1.7, 1.7, 0.6, 18, 0, 0.4 + i * 1.6, 0), c], [cyl(1.5, 1.5, 0.35, 18, 0, 0.85 + i * 1.6, 0), '#ffffff'], [cyl(1.7, 1.7, 0.6, 18, 0, 1.3 + i * 1.6, 0), c]]), n: 22, d: [4, 40], s: [0.8, 1.6] }
    ],
    moon: [
      { parts: [[place(new THREE.TorusGeometry(4, 1.1, 8, 26), 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.6), '#918ba8'], [cyl(3.8, 3.8, 0.12, 24, 0, 0.1, 0), '#6d6787']], n: 60, d: [3, 80], s: [0.5, 2.2] },
      { parts: [[cyl(1.3, 1.5, 6, 14, 0, 4.4, 0), '#fff3d6'], [cyl(1.34, 1.42, 1, 14, 0, 5.4, 0), '#e23d28'], [cyl(0, 1.3, 2.8, 14, 0, 8.8, 0), '#e23d28'], [cyl(0.5, 0.5, 0.3, 14, 0, 6.6, 1.26, Math.PI / 2), '#8ff0ff'], ...[0, 1, 2].map(i => [box(0.2, 2.6, 1.7, Math.cos(i * 2.09) * 1.8, 1.7, Math.sin(i * 2.09) * 1.8, 0, -i * 2.09 + Math.PI / 2, 0), '#0d7c7c'])], n: 12, d: [5, 40], s: [1, 2.2], tilt: 0.1 },
      { parts: [[cyl(3.2, 3.4, 0.8, 20, 0, 0.4, 0), '#fff3d6'], [box(1.4, 2, 1.6, 0, 1, 2.9), '#e23d28']], glow: [[place(new THREE.SphereGeometry(3, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.8, 0), '#7fd8ea']], n: 11, d: [5, 40], s: [1, 1.9] },
      { parts: post(3.4, '#fff3d6'), glow: [[ball(0.5, 10, 0, 3.7, 0), '#8ff0ff']], n: 40, d: [1.2, 3], s: [1, 1] },
      { parts: [[ball(2, 7, 0, 0.6, 0, 0.4, 0.7, 0, 1, 0.7, 1.2), '#8b859f']], n: 80, d: [3, 80], s: [0.4, 2] }
    ],
    foundry: [
      { parts: [[cyl(1.8, 2.8, 18, 14, 0, 9, 0), '#6b4a44'], [cyl(2.1, 2.1, 1.2, 14, 0, 17.6, 0), '#2a2024'], [cyl(2.5, 2.6, 0.8, 14, 0, 6, 0), '#ffb21a']], glow: [[cyl(1.6, 1.6, 0.4, 14, 0, 18.2, 0), '#ff7a2a']], n: 20, d: [6, 60], s: [0.8, 1.5] },
      { parts: [[place(new THREE.SphereGeometry(2.6, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0, 3.2, 0), '#33343d'], [ring(2.6, 0.3, 20, 0, 3.2, 0, Math.PI / 2), '#8b8f9c'], ...[0, 1, 2].map(i => [cyl(0.2, 0.2, 2.6, 6, Math.cos(i * 2.09) * 1.8, 1, Math.sin(i * 2.09) * 1.8), '#8b8f9c'])], glow: [[cyl(2.5, 2.5, 0.2, 20, 0, 3.15, 0), '#ff8a2a']], n: 28, d: [4, 40], s: [0.8, 1.7] },
      { parts: [[cog(3.4, 12, 1.1), '#8b8f9c']], n: 36, d: [5, 55], s: [0.7, 2.2], sink: 0.35, tilt: 0.4 },
      { parts: [[cyl(0.8, 0.8, 10, 12, 0, 0.9, 0, 0, 0, Math.PI / 2), '#b5502f'], [cyl(1.1, 1.1, 0.6, 12, -3, 0.9, 0, 0, 0, Math.PI / 2), '#8b8f9c'], [cyl(1.1, 1.1, 0.6, 12, 3, 0.9, 0, 0, 0, Math.PI / 2), '#8b8f9c'], [cyl(0.8, 0.8, 5, 12, 4.4, 3, 0), '#b5502f'], [ring(0.8, 0.14, 14, 0, 2.3, 0, Math.PI / 2), '#e23d28']], n: 24, d: [4, 40], s: [0.8, 1.5], face: true },
      { parts: post(4.6, '#1d1a20'), glow: [[box(1, 1.2, 1, 0, 4.9, 0), '#ffb84a']], n: 40, d: [1.5, 4], s: [1, 1] }
    ]
  };
  return S[id];
}

const HAZARD = {
  coast: () => ({ roll: true, m: solid([[ball(2.2, 20), '#f28a1d'], [ball(0.35, 8, 0, 2.15, 0), '#4f9d3a'], [ball(0.35, 8, 0, -2.15, 0), '#c96a10']]) }),
  canyon: () => ({ swing: true, m: solid([[cyl(0.14, 0.14, 15, 8, 0, 9.4, 0), '#d9a441'], [cyl(2.4, 2.4, 0.8, 26, 0, 1.9, 0, Math.PI / 2), '#f0c25a'], [cyl(1.7, 1.7, 0.94, 22, 0, 1.9, 0, Math.PI / 2), '#e23d28']]) }),
  frost: () => ({ roll: true, m: solid([[ball(2.4, 18), '#f7fbff'], [ball(1.2, 10, 1.1, 1.1, 0.9), '#d5e6f7'], [ball(1.2, 10, -1.2, -0.8, 1), '#d5e6f7']], MATTE) }),
  toybox: () => ({ turn: true, m: solid([[slab(2.2, 5, 0.6, 0.3, 0, 0.6, 0), '#1d2433'], [cyl(1, 1, 3, 16, 0, 2, 0.8, Math.PI / 2), '#e23d28'], [box(2.2, 2.6, 1.6, 0, 2.3, -1.5), '#0d7c7c'], [slab(2.7, 2.2, 0.2, 0.2, 0, 3.7, -1.5), '#f5b21a'], [cyl(0.5, 0.3, 1.2, 12, 0, 3.4, 1.7), '#f5b21a'], [ball(0.4, 10, 0, 2, 2.4), '#ffe7a8'],
    ...[-1.5, 0, 1.5].flatMap(z => [[cyl(0.6, 0.6, 0.3, 14, -1.2, 0.6, z, 0, 0, Math.PI / 2), '#f0c25a'], [cyl(0.6, 0.6, 0.3, 14, 1.2, 0.6, z, 0, 0, Math.PI / 2), '#f0c25a']])]) }),
  marsh: () => ({ turn: true, m: solid([[ball(2, 18, 0, 1.2, 0, 0, 0, 0, 0.95, 0.65, 1.25), '#1f8a6a'], [box(0.12, 0.3, 4.4, 0, 2.4, 0), '#0f4a3a'], [ball(0.9, 12, 0, 1.1, 2.6), '#12302a'], [ball(0.28, 8, -0.45, 1.5, 3.2), '#ffcf4a'], [ball(0.28, 8, 0.45, 1.5, 3.2), '#ffcf4a'],
    ...[-1.2, 0, 1.2].flatMap(z => [[cyl(0.13, 0.1, 1.6, 6, -2, 0.6, z, 0, 0, -0.8), '#12302a'], [cyl(0.13, 0.1, 1.6, 6, 2, 0.6, z, 0, 0, 0.8), '#12302a']])]) }),
  picnic: () => ({ roll: true, disc: true, m: solid([[cyl(2.4, 2.4, 0.9, 26, 0, 0, 0, Math.PI / 2), '#c98a45'], [cyl(1.9, 1.9, 1.02, 24, 0, 0, 0, Math.PI / 2), '#e0a95e'], [cyl(0.9, 0.9, 1.2, 18, 0, 0, 0, Math.PI / 2), '#e0263a']]) }),
  moon: () => ({ turn: true, m: solid([[slab(3, 4.4, 0.7, 0.5, 0, 1, 0), '#fff3d6'], [place(new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.8, 0.4), '#8ff0ff'], [cyl(0.06, 0.06, 2, 6, 0.8, 2.8, -1.4), '#8b8f9c'], [cyl(0.9, 0.2, 0.4, 14, 0.8, 3.8, -1.4, 0.6), '#e23d28'],
    ...[-1.5, 0, 1.5].flatMap(z => [[cyl(0.8, 0.8, 0.7, 14, -1.7, 0.8, z, 0, 0, Math.PI / 2), '#3b3566'], [cyl(0.8, 0.8, 0.7, 14, 1.7, 0.8, z, 0, 0, Math.PI / 2), '#3b3566']])]) }),
  foundry: () => ({ swing: true, m: solid([[cyl(0.16, 0.16, 14, 8, 0, 10.6, 0), '#8b8f9c'], [cyl(1.9, 2.4, 3, 8, 0, 2, 0), '#55565f'], [cyl(2.5, 2.5, 0.5, 8, 0, 0.7, 0), '#ffb21a'], [cyl(2, 2, 0.5, 8, 0, 3.6, 0), '#ffb21a']]) })
};

function skyFor(track) {
  const p = track.pal, night = ['frost', 'marsh', 'moon', 'foundry'].includes(track.id), g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color(p.skyTop) }, b: { value: new THREE.Color(p.skyLow) }, c: { value: new THREE.Color(p.fog) }, aurora: { value: track.id === 'frost' ? 1 : 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 a, b, c; uniform float aurora;
      void main(){ vec3 n = normalize(d); float h = n.y;
        vec3 col = mix(c, b, smoothstep(-.02, .09, h)); col = mix(col, a, smoothstep(.05, .55, h));
        float ang = atan(n.x, n.z); float w = sin(ang * 5. + sin(ang * 11.) * .8) * .06;
        float band = exp(-pow((h - .3 - w) * 13., 2.)) + .6 * exp(-pow((h - .42 + w) * 15., 2.));
        col += aurora * band * mix(vec3(.1, .75, .5), vec3(.5, .25, .8), smoothstep(.25, .5, h)) * (.7 + .3 * sin(ang * 24. + sin(ang * 7.) * 3.)) * .55;
        gl_FragColor = vec4(col, 1.); }`
  }));
  g.add(dome);
  const rng = makeRng(4);
  if (night) {
    const n = track.id === 'moon' ? 1400 : 500, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = 0.08 + 0.92 * rng(), t = rng() * 6.283, r = Math.sqrt(1 - y * y);
      a.set([r * Math.cos(t) * 850, y * 850, r * Math.sin(t) * 850], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: track.id === 'moon' ? 3.2 : 2.4, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
  } else {
    const puffs = [];
    for (let i = 0; i < 16; i++) {
      const t = i / 16 * 6.283 + rng(), r = 560 + rng() * 160, y = 110 + rng() * 120, s = 20 + rng() * 24;
      for (let k = -1; k <= 1; k++) puffs.push([ball(1, 10, Math.cos(t) * r - Math.sin(t) * k * s * 1.1, y - Math.abs(k) * s * 0.2, Math.sin(t) * r + Math.cos(t) * k * s * 1.1, 0, 0, 0, s * (k ? 0.9 : 1.3), s * (k ? 0.45 : 0.7), s * (k ? 0.9 : 1.3)), track.id === 'canyon' ? '#ffcfae' : '#ffffff']);
    }
    g.add(new THREE.Mesh(merge(puffs), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.8 })));
  }
  if (track.id === 'moon') {
    const planet = new THREE.Mesh(merge([[ball(70, 32), '#f07a1c'], [ring(100, 7, 60, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.12), '#ffe7a8'], [ring(120, 4, 60, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.12), '#7fd6c8'], [cyl(70.6, 70.6, 10, 40, 0, 8, 0), '#ffc85e'], [cyl(63, 63.4, 8, 40, 0, 31, 0), '#ffc85e']]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    planet.position.set(-330, 260, -560);
    planet.rotation.set(0.35, 0, 0.3);
    g.add(planet);
  }
  if (track.id === 'canyon') {
    const sun = new THREE.Mesh(new THREE.CircleGeometry(60, 40), new THREE.MeshBasicMaterial({ color: 0xffe2a0, fog: false }));
    sun.position.set(520, 95, -560);
    sun.lookAt(0, 0, 0);
    g.add(sun);
  }
  g.traverse(o => { o.renderOrder = -1; o.frustumCulled = false; });
  return g;
}

class World {
  constructor(course, race) {
    const t = this.track = course.track, p = t.pal;
    this.course = course;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(new THREE.Color(p.fog), p.fogNear, p.fogFar);
    this.scene.environment = ENV;
    this.sky = skyFor(t);
    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(lin(p.sun), p.sunPow * 1.12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -62;
    c.right = c.top = 62;
    c.near = 10;
    c.far = 260;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.05;
    this.sunDir = new THREE.Vector3(...({ canyon: [80, 62, -85], moon: [70, 70, 60] }[t.id] || [55, 95, 40]));
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(lin(p.skyLow), lin(p.ground[1]), p.amb * (['frost', 'marsh', 'moon', 'foundry'].includes(t.id) ? 0.95 : 0.55)));
    this.spinners = [];
    this.ground();
    this.road();
    this.start();
    this.markings();
    this.scenery();
    if (race) this.pieces(race);
  }

  ground() {
    const c = this.course, G = c.G, p = this.track.pal, geo = new THREE.BufferGeometry();
    const pos = new Float32Array(G * G * 3), col = new Float32Array(G * G * 3), idx = [];
    const g0 = lin(p.ground[0]), g1 = lin(p.ground[1]), g2 = lin(p.ground[2]), q = new THREE.Color(), id = this.track.id;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const n = j * G + i, x = c.x0 + i * c.sx, z = c.z0 + j * c.sz, y = c.hgt[n];
      pos.set([x, y, z], n * 3);
      const v = noise2(x / 23, z / 23);
      if (id === 'coast') q.copy(g0).lerp(g1, smooth(1.2, 3.4, y + v)).lerp(g2, smooth(5, 13, y + v * 3));
      else if (id === 'canyon') q.copy(Math.floor(y / 4 + v * 0.6) % 2 ? g0 : g1).lerp(g2, smooth(14, 40, y) * 0.8 + v * 0.15);
      else q.copy(g0).lerp(g1, v).lerp(g2, smooth(6, 18, y) * 0.85);
      if (id === 'foundry' || id === 'marsh') q.lerp(lin(id === 'marsh' ? '#1a3a38' : '#7a2a14'), smooth(1.4, -0.4, y));
      q.toArray(col, n * 3);
      if (i < G - 1 && j < G - 1) idx.push(n, n + G, n + 1, n + 1, n + G, n + G + 1);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, MATTE);
    m.receiveShadow = true;
    this.scene.add(m);
    const liquid = { coast: ['#1f9fb5', -1.6], marsh: ['#17685f', 0.1], foundry: ['#ff6a1c', 0.4] }[id];
    const far = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 1, 1), liquid && id === 'foundry' ? new THREE.MeshBasicMaterial({ color: lin(liquid[0]) })
      : new THREE.MeshStandardMaterial({ color: lin(liquid ? liquid[0] : p.ground[0]), roughness: liquid ? 0.12 : 0.9, metalness: liquid ? 0.25 : 0 }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = liquid ? liquid[1] : -1.1;
    this.liquid = liquid ? far : null;
    this.liquidY = far.position.y;
    this.scene.add(far);
  }

  road() {
    const c = this.course, N = c.N, w = c.hw + 1.2, pos = [], uv = [], idx = [], reps = Math.round(N * c.ds / 18);
    const across = [[-w, -1.1, 0], [-w, 0.1, 0], [-c.hw, 0.02, 0.055], [c.hw, 0.02, 0.945], [w, 0.1, 1], [w, -1.1, 1]];
    for (let i = 0; i <= N; i++) {
      const p = c.P[i % N], r = c.R[i % N];
      for (const [l, y, u] of across) { pos.push(p.x + r.x * l, p.y + y, p.z + r.z * l); uv.push(u, i / N * reps); }
      if (i < N) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 6; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tex = roadTexture(this.track);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const shiny = { frost: 0.25, foundry: 0.45, moon: 0.4 }[this.track.id] || 0.75;
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: shiny, metalness: shiny < 0.5 ? 0.2 : 0, side: THREE.DoubleSide, envMapIntensity: 0.6 }));
    m.receiveShadow = true;
    this.scene.add(m);
  }

  // A flat patch that hugs the road between two points of the lap.
  patch(i, lat, halfW, len, tex, lift = 0.06) {
    const c = this.course, n = Math.max(2, Math.ceil(len / c.ds)), pos = [], uv = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const j = (i + Math.round((k / n - 0.5) * len / c.ds) + c.N) % c.N, p = c.P[j], r = c.R[j];
      for (const s of [-1, 1]) { pos.push(p.x + r.x * (lat + s * halfW), p.y + lift, p.z + r.z * (lat + s * halfW)); uv.push(s < 0 ? 0 : 1, k / n); }
      if (k < n) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.scene.add(m);
    return m;
  }

  markings() {
    this.chev = chevrons();
    this.chev.wrapT = THREE.RepeatWrapping;
    for (const p of this.course.pads) this.patch(p.i, p.lat, p.w, p.len, this.chev);
    for (const r of this.course.ramps) {
      const c = this.course, w = r.w, l = r.len, h = r.h, geo = new THREE.BufferGeometry();
      const v = [[-w, 0, 0], [w, 0, 0], [-w, h, l], [w, h, l], [-w, -0.4, l], [w, -0.4, l], [-w, -0.4, 0], [w, -0.4, 0]];
      const tri = [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 0, 6, 2, 6, 4, 2, 1, 3, 7, 7, 3, 5];
      geo.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(i => v[i]), 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap(i => [(v[i][0] + w) / (2 * w), v[i][2] / l]), 2));
      geo.computeVertexNormals();
      const stripes = canvasTex(128, 128, (g, W, H) => {
        g.fillStyle = '#f5b21a';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#1d2433';
        for (let k = -4; k < 8; k++) { g.beginPath(); g.moveTo(k * 32, H); g.lineTo(k * 32 + 16, H); g.lineTo(k * 32 + 80, 0); g.lineTo(k * 32 + 64, 0); g.fill(); }
      });
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.5, side: THREE.DoubleSide }));
      const at = c.at(r.i, r.lat);
      m.position.set(at.x, at.y + 0.02, at.z);
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.asin(c.T[r.i].y), at.h, 0);
      m.castShadow = true;
      this.scene.add(m);
    }
  }

  start() {
    const c = this.course, check = canvasTex(256, 32, (g) => {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 16; i++) { g.fillStyle = (i + j) % 2 ? '#ffffff' : '#1d2433'; g.fillRect(i * 16, j * 16, 16, 16); }
    });
    this.patch(0, 0, c.hw, 4, check, 0.05);
    const at = c.at(0, 0), w = c.hw + 2.6, g = new THREE.Group();
    g.position.set(at.x, at.y, at.z);
    g.rotation.y = at.h;
    const parts = [];
    for (const s of [-1, 1]) {
      parts.push([cyl(0.75, 0.9, 9.5, 14, s * w, 4.2, 0), '#e23d28'], [cyl(1.2, 1.3, 0.9, 14, s * w, 0.2, 0), '#f0c25a'], [ball(1.05, 14, s * w, 9.6, 0), '#f0c25a']);
      for (const y of [2, 4.4, 6.8]) parts.push([cyl(0.92, 0.94, 0.5, 14, s * w, y, 0), '#fff3d6']);
    }
    parts.push([box(w * 2 - 1, 2.9, 0.5, 0, 8.2, 0), '#0d7c7c']);
    g.add(solid(parts));
    const sign = canvasTex(1024, 128, (q, W, H) => {
      q.fillStyle = '#0d7c7c';
      q.fillRect(0, 0, W, H);
      q.strokeStyle = '#f0c25a';
      q.lineWidth = 8;
      q.strokeRect(8, 8, W - 16, H - 16);
      q.fillStyle = '#fff3d6';
      q.font = '700 72px Shrikhand, Georgia, serif';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillText('Windup Derby', W / 2, H / 2 + 6);
    });
    for (const s of [0, Math.PI]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 - 2, 2.7), new THREE.MeshBasicMaterial({ map: sign }));
      m.position.set(0, 8.2, s ? -0.28 : 0.28);
      m.rotation.y = s;
      g.add(m);
    }
    const key = solid([[cyl(0.35, 0.35, 2.2, 12, 0, -1.6, 0), '#f0c25a'], [ring(1.3, 0.42, 26, -1.5, 0.6, 0), '#f0c25a'], [ring(1.3, 0.42, 26, 1.5, 0.6, 0), '#f0c25a']]);
    key.position.y = 12;
    g.add(key);
    this.spinners.push(q => { key.rotation.y = q * 1.4; });
    this.scene.add(g);
  }

  scenery() {
    const c = this.course, rng = makeRng(21), taken = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const item of sceneryFor(this.track.id)) {
      const spots = [];
      for (let tries = 0; tries < item.n * 9 && spots.length < item.n; tries++) {
        const i = Math.floor(rng() * c.N), side = rng() < 0.5 ? -1 : 1, s = lerp(item.s[0], item.s[1], rng());
        const lat = side * (c.wall + lerp(item.d[0], item.d[1], rng() * rng()) + 1.4 * s);
        const p = c.P[i], r = c.R[i], x = p.x + r.x * lat, z = p.z + r.z * lat;
        if (c.distToLine(x, z) < c.wall + 1 + 1.6 * s) continue;
        if (taken.some(o => (o[0] - x) ** 2 + (o[1] - z) ** 2 < (o[2] + 2.2 * s) ** 2)) continue;
        let y = c.terrain(x, z);
        if (item.float !== undefined) { if (y > this.liquidY - 0.2) continue; y = this.liquidY + item.float; }
        else if (y < (this.liquid ? this.liquidY + 0.4 : -0.9)) continue;
        if (item.d[1] > 5) taken.push([x, z, 2.2 * s]);
        const face = item.face ? Math.atan2(p.x - x, p.z - z) : rng() * 6.283, tilt = item.tilt || 0;
        e.set((rng() - 0.5) * tilt * 2, face, (rng() - 0.5) * tilt * 2, 'YXZ');
        q.setFromEuler(e);
        spots.push(m4.compose(new THREE.Vector3(x, y - 0.15 + (item.sink ? s * 1.2 : 0), z), q, new THREE.Vector3(s, s, s)).clone());
      }
      for (const [parts, mat] of [[item.parts, TIN], [item.glow, GLOW]]) {
        if (!parts || !spots.length) continue;
        const im = new THREE.InstancedMesh(merge(parts), mat, spots.length);
        spots.forEach((s, i) => im.setMatrixAt(i, s));
        im.castShadow = mat === TIN;
        im.receiveShadow = mat === TIN;
        im.frustumCulled = false;
        this.scene.add(im);
      }
    }
    // Fence posts and rail along the outer limit, wherever it isn't overlapping another stretch.
    const posts = [], p = this.track.pal;
    for (let i = 0; i < c.N; i += 2) for (const s of [-1, 1]) {
      const l = s * (c.wall + 1.1), x = c.P[i].x + c.R[i].x * l, z = c.P[i].z + c.R[i].z * l;
      if (c.distToLine(x, z) < c.wall + 0.3) continue;
      e.set(0, c.H[i], 0);
      posts.push(m4.compose(new THREE.Vector3(x, c.terrain(x, z), z), q.setFromEuler(e), new THREE.Vector3(1, 1, 1)).clone());
    }
    const im = new THREE.InstancedMesh(merge([[cyl(0.2, 0.24, 1.7, 8, 0, 0.7, 0), p.curb[0]], [ball(0.3, 8, 0, 1.6, 0), '#f0c25a'], [box(0.14, 0.26, 4.3, 0, 1.05, 0), p.curb[1]]]), TIN, posts.length);
    posts.forEach((s, i) => im.setMatrixAt(i, s));
    im.castShadow = true;
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // Things that move during a race.
  pieces(race) {
    this.race = race;
    const cogM = merge([[cog(0.8, 9, 0.35), '#f0c25a']]);
    const shell = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.3, depthWrite: false });
    const cap = merge([[place(new THREE.SphereGeometry(1.42, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), '#e23d28'], [ring(1.42, 0.1, 24, 0, 0, 0, Math.PI / 2), '#fff3d6']]);
    this.crates = race.crates.map((q, n) => {
      const g = new THREE.Group(), core = new THREE.Mesh(cogM, TIN), glass = new THREE.Mesh(new THREE.SphereGeometry(1.4, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), shell), base = new THREE.Mesh(cap, TIN);
      core.position.y = 0.35;
      base.castShadow = true;
      g.add(core, glass, base);
      g.position.set(q.x, q.y + 1.7, q.z);
      this.scene.add(g);
      return { g, core, n };
    });
    this.haz = race.haz.map(h => {
      const o = HAZARD[this.track.id]();
      this.scene.add(o.m);
      if (o.swing) {
        const at = this.course.at(h.i, 0), w = this.course.hw + 3.6, f = solid([[cyl(0.5, 0.7, 18, 10, -w, 8, 0), '#3d2a2c'], [cyl(0.5, 0.7, 18, 10, w, 8, 0), '#3d2a2c'], [box(w * 2 + 1.6, 1.2, 1.2, 0, 17.2, 0), '#d9a441']]);
        f.position.set(at.x, at.y, at.z);
        f.rotation.y = at.h;
        this.scene.add(f);
      }
      return { ...o, h };
    });
    const slick = canvasTex(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      g.fillStyle = 'rgba(24,18,34,.92)';
      for (const [x, y, r] of [[64, 64, 38], [36, 52, 20], [92, 56, 22], [60, 96, 20], [84, 90, 16], [44, 30, 13]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(150,220,255,.5)';
      g.beginPath(); g.ellipse(52, 50, 15, 6, -0.6, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,150,220,.4)';
      g.beginPath(); g.ellipse(78, 74, 12, 5, 0.5, 0, 7); g.fill();
    });
    this.slicks = Array.from({ length: 14 }, () => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: slick, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      return m;
    });
    this.corks = Array.from({ length: 8 }, () => {
      const m = solid([[cyl(0.55, 0.42, 1.5, 12, 0, 0, 0, Math.PI / 2), '#c98a45'], [cyl(0.57, 0.57, 0.2, 12, 0, 0, 0.5, Math.PI / 2), '#e23d28']]);
      m.visible = false;
      this.scene.add(m);
      return m;
    });
  }

  update(t, dt) {
    this.chev.offset.y = -(t * 1.6) % 1;
    for (const f of this.spinners) f(t);
    if (this.liquid && this.track.id !== 'foundry') this.liquid.position.y = this.liquidY + Math.sin(t * 0.8) * 0.12;
    const r = this.race;
    if (!r) return;
    r.crates.forEach((q, i) => {
      const o = this.crates[i];
      o.g.visible = q.off <= 0 || q.off < 0.3;
      o.g.scale.setScalar(q.off > 0 ? 1 - q.off / 0.3 : 1);
      o.g.position.y = q.y + 1.7 + Math.sin(t * 2.4 + i) * 0.16;
      o.g.rotation.y = t * 0.9 + i;
      o.core.rotation.y = t * 2.6;
    });
    for (const o of this.haz) {
      const { h, m } = o, at = this.course.at(h.i, 0);
      if (o.swing) {
        const a = Math.asin(clamp(h.lat / 15, -1, 1));
        m.position.set(at.x, at.y + 17, at.z);
        m.rotation.set(0, 0, 0);
        m.rotation.y = at.h;
        m.rotateZ(-a);
        m.translateY(-16.6);
      } else {
        m.position.set(h.x, h.y + (o.roll ? h.r : 0), h.z);
        if (o.roll) { m.rotation.set(0, at.h, 0); m.rotateZ(h.lat / h.r); } else m.rotation.set(0, at.h + (h.vel > 0 ? -Math.PI / 2 : Math.PI / 2), 0);
      }
    }
    this.slicks.forEach((m, i) => {
      const s = r.slicks[i];
      m.visible = !!s;
      if (s) m.position.set(s.x, s.y + 0.08, s.z);
    });
    this.corks.forEach((m, i) => {
      const s = r.corks[i];
      m.visible = !!s;
      if (s) { m.position.set(s.x, s.y, s.z); m.rotation.set(0, s.yaw, 0); m.rotateZ(t * 14); }
    });
  }

  lightAt(x, y, z) {
    this.sun.target.position.set(x, y, z);
    this.sun.position.set(x, y, z).add(this.sunDir);
    this.sun.target.updateMatrixWorld();
  }

  dispose() {
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && ![TIN, MATTE, GLOW].includes(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
  }
}

// A soft studio reflection so the tin looks like tin.
let ENV = null;
function makeEnv(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  const dome = new THREE.SphereGeometry(50, 24, 16), P = dome.attributes.position, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) new THREE.Color(0.30, 0.26, 0.24).lerp(new THREE.Color(0.62, 0.70, 0.80), smooth(-15, 30, P.getY(i))).toArray(col, i * 3);
  dome.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  for (const [x, y, z, w, h] of [[20, 30, 10, 18, 10], [-25, 22, -12, 12, 16], [5, 26, -30, 24, 5]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3, 2.7), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  ENV = pm.fromScene(s, 0.03).texture;
  pm.dispose();
}
