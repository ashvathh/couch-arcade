// The place it all happens: pitch, goals, stands, crowd, sky and weather.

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

const LOOKS = {
  night: { top: '#0b1030', low: '#33406f', sun: '#fff7e6', sunP: 1.2, amb: 0.7, grass: ['#2f7f3d', '#38904a'], line: '#f4f6ee', stand: '#2b3352', roof: '#141a33', fog: '#1d2650', dir: [30, 70, 45], lit: true },
  day: { top: '#3f97d8', low: '#dff0f5', sun: '#fff3d2', sunP: 1.15, amb: 0.6, grass: ['#478a3c', '#529a46'], line: '#ffffff', stand: '#a5b4c2', roof: '#e6eaea', fog: '#cfe6ee', dir: [45, 60, 38] },
  rain: { top: '#3b4652', low: '#8b98a1', sun: '#e8f0f5', sunP: 1.05, amb: 0.95, grass: ['#2c6b3a', '#337743'], line: '#e8eee9', stand: '#4b5661', roof: '#2d353d', fog: '#78858e', dir: [20, 70, 40], lit: true },
  snow: { top: '#7f95ad', low: '#dfe8ee', sun: '#fff4e4', sunP: 0.62, amb: 0.62, grass: ['#d3dfe6', '#e2ebf0'], line: '#d2453a', stand: '#6d7f92', roof: '#eef4f7', fog: '#d3dfe7', dir: [35, 55, 45], lit: true },
  cage: { top: '#1c1440', low: '#ff8f6b', sun: '#ffd9b0', sunP: 1.35, amb: 0.8, grass: ['#2d4a78', '#345488'], line: '#ffd76a', stand: '#3a2f55', roof: '#241c3d', fog: '#a0587a', dir: [35, 60, 40], lit: true }
};

const BOARDS = ['Pomelo Fizz', 'Kettle & Crumb', 'Northlight Tyres', 'Oddsock Laundry', 'Bramble Bank', 'Tangent Radio', 'Lanternport Ferries', 'Quill Paper Co'];

class Ground {
  constructor(match) {
    const v = this.v = match.venue, f = this.f = match.f, k = this.k = LOOKS[v.id], s = this.scene = new THREE.Scene(), L = f.L / 2, W = f.W / 2;
    s.fog = new THREE.Fog(new THREE.Color(k.fog), 120, 420);
    s.background = new THREE.Color(k.fog);
    this.kits = [match.sides[0].club.kit, match.sides[1].club.kit];
    this.sky();
    const sun = this.sun = new THREE.DirectionalLight(lin(k.sun), k.sunP);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 10, far: 180 });
    sun.shadow.bias = -0.0004;
    this.sunDir = new THREE.Vector3(...k.dir);
    s.add(sun, sun.target, new THREE.HemisphereLight(lin(k.low), lin(k.grass[0]), k.amb));
    if (k.lit) { const fill = new THREE.DirectionalLight(lin(k.sun), k.sunP * 0.4); fill.position.set(-40, 50, -30); s.add(fill); }
    this.pitch();
    for (const e of [-1, 1]) this.goal(e);
    if (v.cage) this.cage(); else this.stadium();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 14), new THREE.MeshStandardMaterial({ map: this.ballTex(v.snow), roughness: 0.45 }));
    this.ball.castShadow = true;
    s.add(this.ball);
    this.spinQ = new THREE.Quaternion();
    if (v.rain || v.snow) this.weather();
    this.cheer = 0;
  }

  ballTex(snow) {
    return canvasTex(256, 128, g => {
      g.fillStyle = snow ? '#ff7a2a' : '#ffffff';
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = snow ? '#1f2333' : '#d2354b';
      for (let i = 0; i < 6; i++) { const x = i * 42.7 + 21, y = i % 2 ? 44 : 84; g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x + 14, y + 9); g.lineTo(x - 14, y + 9); g.fill(); }
      g.fillStyle = snow ? '#1f2333' : '#25306b';
      g.fillRect(0, 0, 256, 10);
      g.fillRect(0, 118, 256, 10);
    });
  }

  sky() {
    const k = this.k, dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(k.top) }, b: { value: new THREE.Color(k.low) } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float h; uniform vec3 a, b; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.02, .5, h)), 1.); }' }));
    dome.renderOrder = -1;
    this.scene.add(dome);
  }

  pitch() {
    const f = this.f, k = this.k, m = 5, PX = Math.min(22, 2600 / (f.L + 2 * m)), W = Math.round((f.L + 2 * m) * PX), H = Math.round((f.W + 2 * m) * PX), rng = makeRng(5), cage = this.v.cage;
    const tex = canvasTex(W, H, g => {
      g.fillStyle = k.grass[0];
      g.fillRect(0, 0, W, H);
      const n = f.L > 90 ? 18 : 12, sw = f.L * PX / n;
      g.fillStyle = k.grass[1];
      if (!cage) for (let i = 0; i < n; i += 2) g.fillRect(m * PX + i * sw, 0, sw, H);
      for (let i = 0; i < 26000; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; g.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 2 + rng() * 5); }
      if (this.v.rain) for (let i = 0; i < 26; i++) { const x = rng() * W, y = rng() * H, r = 20 + rng() * 60, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(12,30,30,.4)'); q.addColorStop(1, 'rgba(12,30,30,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      g.strokeStyle = g.fillStyle = k.line;
      g.lineWidth = 0.13 * PX;
      const X = x => (x + f.L / 2 + m) * PX, Z = z => (z + f.W / 2 + m) * PX, rect = (x, z, w, h) => g.strokeRect(X(x), Z(z), w * PX, h * PX), arc = (x, z, r, a, b) => { g.beginPath(); g.arc(X(x), Z(z), r * PX, a, b); g.stroke(); }, dot = (x, z) => { g.beginPath(); g.arc(X(x), Z(z), 0.16 * PX, 0, 7); g.fill(); };
      rect(-f.L / 2, -f.W / 2, f.L, f.W);
      g.beginPath(); g.moveTo(X(0), Z(-f.W / 2)); g.lineTo(X(0), Z(f.W / 2)); g.stroke();
      const cr = f.L > 90 ? 9.15 : f.L * 0.085;
      arc(0, 0, cr, 0, 7);
      dot(0, 0);
      for (const e of [-1, 1]) {
        rect(e > 0 ? f.L / 2 - f.boxD : -f.L / 2, -f.boxW / 2, f.boxD, f.boxW);
        rect(e > 0 ? f.L / 2 - f.boxD * 0.34 : -f.L / 2, -f.boxW * 0.23, f.boxD * 0.34, f.boxW * 0.46);
        dot(e * (f.L / 2 - f.spot), 0);
        const half = Math.acos((f.boxD - f.spot) / (cr * 0.9));
        if (half > 0) arc(e * (f.L / 2 - f.spot), 0, cr * 0.9, e > 0 ? Math.PI - half : -half, e > 0 ? Math.PI + half : half);
        if (!cage) for (const w of [-1, 1]) { const a = e > 0 ? (w > 0 ? Math.PI : Math.PI / 2) : (w > 0 ? -Math.PI / 2 : 0); arc(e * f.L / 2, w * f.W / 2, 1, a, a + Math.PI / 2); }
      }
    });
    const wet = this.v.rain || cage, p = new THREE.Mesh(new THREE.PlaneGeometry(f.L + 2 * m, f.W + 2 * m), new THREE.MeshStandardMaterial({ map: tex, roughness: wet ? 0.42 : 0.95, metalness: wet ? 0.06 : 0 }));
    p.rotation.x = -Math.PI / 2;
    p.receiveShadow = true;
    const out = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: lin(cage ? '#4b4560' : this.v.snow ? '#e4ecf0' : k.grass[0]), roughness: 1 }));
    out.rotation.x = -Math.PI / 2;
    out.position.y = -0.03;
    out.receiveShadow = true;
    this.scene.add(p, out);
  }

  goal(e) {
    const f = this.f, g = new THREE.Group(), r = 0.075, w = f.gw / 2, h = f.gh, dp = 1.8, white = '#ffffff';
    g.position.x = e * f.L / 2;
    g.rotation.y = e > 0 ? 0 : Math.PI;
    g.add(solid([[cyl(r, r, h + r, 12, 0, h / 2, -w), white], [cyl(r, r, h + r, 12, 0, h / 2, w), white], [cyl(r, r, f.gw + 2 * r, 12, 0, h, 0, Math.PI / 2), white],
      [cyl(0.035, 0.035, dp, 6, dp / 2, 0.03, -w, 0, 0, Math.PI / 2), '#c7ccd4'], [cyl(0.035, 0.035, dp, 6, dp / 2, 0.03, w, 0, 0, Math.PI / 2), '#c7ccd4'], [cyl(0.035, 0.035, f.gw, 6, dp, 0.03, 0, Math.PI / 2), '#c7ccd4']]));
    const net = canvasTex(64, 64, c => { c.clearRect(0, 0, 64, 64); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64); });
    net.wrapS = net.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshBasicMaterial({ map: net, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.62 }), top = dp * 0.45;
    const quad = (a, b, c, d, u, v) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2)); return new THREE.Mesh(q, mat); };
    const S = 5.5;
    this['net' + e] = quad([dp, 0, -w], [dp, 0, w], [top, h, w], [top, h, -w], f.gw * S, h * S);
    g.add(this['net' + e], quad([0, h, -w], [0, h, w], [top, h, w], [top, h, -w], f.gw * S, top * S));
    for (const s of [-w, w]) g.add(quad([0, 0, s], [dp, 0, s], [top, h, s], [0, h, s], dp * S, h * S));
    this.scene.add(g);
  }

  boards(x, z, len, rot, i) {
    const cols = [['#d2354b', '#fff'], ['#f6f3ea', '#25306b'], ['#25306b', '#9fd3ee'], ['#f2c84b', '#1b1a24'], ['#1f7a5a', '#fff']];
    const n = Math.max(1, Math.round(len / 9)), t = canvasTex(256 * n, 32, (g, W, H) => { for (let j = 0; j < n; j++) { const [a, b] = cols[(i + j) % 5]; g.fillStyle = a; g.fillRect(j * 256, 0, 256, H); g.fillStyle = b; g.font = '700 23px "Big Shoulders Display", Impact, sans-serif'; g.textAlign = 'center'; g.fillText(BOARDS[(i + j) % BOARDS.length], j * 256 + 128, 24, 236); } });
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.12), [0, 1, 2, 3].map(() => new THREE.MeshLambertMaterial({ color: '#22252f' })).concat([new THREE.MeshBasicMaterial({ map: t }), new THREE.MeshLambertMaterial({ color: '#22252f' })]));
    m.position.set(x, 0.45, z);
    m.rotation.y = rot;
    this.scene.add(m);
  }

  stadium() {
    const f = this.f, k = this.k, L = f.L / 2, W = f.W / 2, big = f.L > 90, rows = big ? 20 : f.L > 60 ? 13 : 8, rng = makeRng(8), seats = [], parts = [];
    const side = (len, off, rot, r, roof) => {
      const at = (x, y, z) => { const c = Math.cos(rot), s = Math.sin(rot); return [x * c + z * s, y, -x * s + z * c]; };
      const add = (w, h, d, x, y, z, c) => parts.push([box(w, h, d, ...at(x, y, z), 0, rot, 0), c]);
      for (let i = 0; i < r; i++) {
        add(len, 0.5 + i * 0.52, 0.86, 0, (0.5 + i * 0.52) / 2 + 0.5, -(off + i * 0.85), i % 2 ? k.stand : '#' + new THREE.Color(k.stand).multiplyScalar(0.9).getHexString());
        for (let x = -len / 2 + 0.5; x < len / 2 - 0.4; x += 0.74) if (rng() < 0.86 && Math.abs((x + 1000) % 17 - 8.5) > 0.7) seats.push([...at(x + rng() * 0.15, 1 + i * 0.52, -(off + i * 0.85)), rot]);
      }
      const top = r * 0.52 + 1, back = off + r * 0.85;
      add(len + 1, top + (roof ? 6 : 1.4), 0.5, 0, (top + (roof ? 6 : 1.4)) / 2, -back - 0.4, k.roof);
      if (roof) { parts.push([box(len + 2, 0.35, r * 0.8 + 2, ...at(0, top + 6.2, -back + r * 0.4 - 0.6), 0, rot, 0), k.roof]); for (let x = -len / 2 + 3; x < len / 2; x += 14) add(0.25, 6, 0.25, x, top + 3, -back + 1.2, '#8f98a8'); add(len + 2, 0.7, 0.25, 0, top + 6, -back + r * 0.8 + 0.3, this.kits[0][1]); }
    };
    side(f.L + 8, W + 6, 0, rows, true);
    side(f.W + 4, L + 7.5, Math.PI / 2, Math.round(rows * 0.8), big);
    side(f.W + 4, L + 7.5, -Math.PI / 2, Math.round(rows * 0.8), big);
    side(f.L + 8, W + 7, Math.PI, 3, false);
    this.scene.add(solid(parts, MATTE, false));
    this.crowd(seats);
    this.boards(0, -W - 4.4, f.L + 4, 0, 0);
    this.boards(L + 5.2, 0, f.W + 2, -Math.PI / 2, 2);
    this.boards(-L - 5.2, 0, f.W + 2, Math.PI / 2, 4);
    const flags = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) flags.push([cyl(0.025, 0.025, 1.5, 6, a * L, 0.75, b * W), '#f4f6ee'], [box(0.42, 0.28, 0.02, a * L + 0.22, 1.36, b * W), '#d2354b']);
    for (const s of [-1, 1]) flags.push([box(7, 0.25, 1.5, s * 9, 0.4, -W - 3), '#dfe5ea'], [box(7, 2, 0.12, s * 9, 1.1, -W - 3.75), '#5a6a80'], [box(7.4, 0.12, 1.9, s * 9, 2.15, -W - 3), this.kits[s > 0 ? 1 : 0][1]]);
    this.scene.add(solid(flags));
    if (k.lit || this.v.id === 'day') {
      const pyl = [], glow = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const x = a * (L + 14), z = b < 0 ? -W - rows * 0.85 - 11 : W + 24, h = big ? 38 : 28;
        pyl.push([cyl(0.35, 0.7, h, 8, x, h / 2, z), '#7d8799'], [box(8, 4.4, 0.6, x, h + 1.5, z, 0.25 * b, 0, 0), '#3b4456']);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) glow.push([cyl(0.55, 0.55, 0.2, 12, x - 3 + i * 1.5, h + 0.2 + j * 1.35, z - b * 0.45, Math.PI / 2 + 0.25 * b), k.lit ? '#fffbe8' : '#d5dde4']);
      }
      this.scene.add(solid(pyl, MATTE, false), new THREE.Mesh(merge(glow), GLOW));
      if (k.lit) {
        const halo = canvasTex(128, 128, g => { const q = g.createRadialGradient(64, 64, 2, 64, 64, 64); q.addColorStop(0, 'rgba(255,250,230,.75)'); q.addColorStop(0.35, 'rgba(255,250,230,.18)'); q.addColorStop(1, 'rgba(255,250,230,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
        for (const a of [-1, 1]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(34); s.position.set(a * (L + 14), (big ? 38 : 28) + 1.5, -W - rows * 0.85 - 10); this.scene.add(s); }
      }
    }
  }

  // Thousands of little people who jump when it matters.
  crowd(seats) {
    const geo = merge([[place(new THREE.CylinderGeometry(0.2, 0.26, 0.62, 6), 0, 0.31, 0), '#ffffff'], [place(new THREE.SphereGeometry(0.15, 7, 5), 0, 0.76, 0), '#e8c3a0']]), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), rng = makeRng(3);
    this.crowdU = { t: { value: 0 }, up: { value: 0 } };
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uT: this.crowdU.t, uUp: this.crowdU.up });
      s.vertexShader = 'uniform float uT, uUp;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float seed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 43758.5);
        transformed.y += max(0., sin(uT * (7. + seed * 5.) + seed * 40.)) * (.03 + uUp * (.25 + seed * .45));
        transformed.x += sin(uT * 1.4 + seed * 30.) * .03;`);
    };
    const im = new THREE.InstancedMesh(geo, mat, seats.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), one = new THREE.Vector3(1, 1, 1);
    const any = ['#e9e4d8', '#30364a', '#8b94a3', '#5a4038', '#c9cfd6'];
    seats.forEach((s, i) => {
      im.setMatrixAt(i, m.compose(new THREE.Vector3(s[0], s[1], s[2]), q.setFromEuler(e.set(0, s[3], 0)), one));
      const side = s[0] < this.f.L * 0.18 ? 0 : 1, r = rng();
      im.setColorAt(i, col.copy(lin(r < 0.42 ? this.kits[side][1] : r < 0.62 ? this.kits[side][2] : any[Math.floor(rng() * 5)])));
    });
    im.frustumCulled = false;
    this.scene.add(im);
  }

  cage() {
    const f = this.f, L = f.L / 2, W = f.W / 2, parts = [], glow = [], rng = makeRng(12), wire = canvasTex(64, 64, g => { g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(220,226,240,.95)'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); });
    wire.wrapS = wire.wrapT = THREE.RepeatWrapping;
    const fence = (len, x, z, rot, op) => { const t = wire.clone(); t.needsUpdate = true; t.repeat.set(len * 2, 8); const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 4), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })); m.position.set(x, 3, z); m.rotation.y = rot; this.scene.add(m); };
    const L2 = L + 2;
    fence(f.L + 4, 0, -W - 0.2, 0, 0.35);
    fence(f.W, -L2, 0, Math.PI / 2, 0.35);
    fence(f.W, L2, 0, Math.PI / 2, 0.35);
    this.boards(0, -W - 0.25, f.L + 4, 0, 1);
    for (const e of [-1, 1]) for (const s of [-1, 1]) { const w = W - f.gw / 2; parts.push([box(0.12, 1, w, e * (L + 0.1), 0.5, s * (f.gw / 2 + w / 2)), s > 0 ? '#d2354b' : '#f2c84b']); }
    parts.push([box(f.L + 4, 0.35, 0.12, 0, 0.17, W + 0.25), '#f2c84b']);
    for (let x = -L2; x <= L2 + 0.1; x += (L2 * 2) / 8) parts.push([cyl(0.07, 0.07, 5, 8, x, 2.5, -W - 0.25), '#c4cbd8']);
    // Rooftop edge and the city beyond
    parts.push([box(f.L + 30, 1.2, 0.8, 0, 0.6, -W - 13), '#5d5478'], [box(0.8, 1.2, f.W + 40, -L - 14, 0.6, 0), '#5d5478'], [box(0.8, 1.2, f.W + 40, L + 14, 0.6, 0), '#5d5478'], [box(6, 3.4, 4, -L - 8, 1.7, -W - 7), '#6d628c'], [cyl(1.8, 1.8, 3.4, 14, L + 8, 3.4, -W - 8), '#8a5a4a'], [cyl(0, 2.1, 1.3, 14, L + 8, 5.7, -W - 8), '#6b4038'], ...[-1, 1].flatMap(a => [-1, 1].map(b => [box(0.15, 2, 0.15, L + 8 + a * 1.1, 1, -W - 8 + b * 1.1), '#4b3a44'])));
    for (let i = 0; i < 74; i++) {
      const a = (i / 74 - 0.5) * 3.7, r = 85 + rng() * 120, x = Math.sin(a) * r, z = -Math.cos(a) * r, h = 14 + rng() * 44, w = 9 + rng() * 11;
      parts.push([box(w, h, w, x, h / 2 - 22, z, 0, -a, 0), ['#2c2350', '#372a5c', '#43305f', '#251d47'][i % 4]]);
      for (let j = 0; j < 9; j++) if (rng() < 0.62) glow.push([box(0.9, 1.2, 0.2, x + (rng() - 0.5) * w * 0.7, h - 24 - rng() * h * 0.6, z + w / 2 + 0.4), rng() < 0.7 ? '#ffd58a' : '#ff9fb0']);
    }
    for (const x of [-L * 0.6, 0, L * 0.6]) { parts.push([cyl(0.1, 0.14, 8, 8, x, 4, -W - 0.9), '#8d94a6'], [box(2.4, 0.3, 0.6, x, 8, -W - 0.5), '#3a3450']); glow.push([box(2.2, 0.12, 0.5, x, 7.8, -W - 0.45), '#fff4d8']); }
    const seats = [];
    for (let i = 0; i < 64; i++) seats.push([-L + rng() * f.L, 0, -W - 1.6 - rng() * 5, 0]);
    for (let i = 0; i < 26; i++) seats.push([(rng() < 0.5 ? -1 : 1) * (L + 3.6 + rng() * 4), 0, (rng() - 0.5) * f.W, rng() * 6]);
    this.scene.add(solid(parts), new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    this.crowd(seats);
    this.scene.fog.near = 90;
    this.scene.fog.far = 330;
  }

  weather() {
    const n = this.v.snow ? 900 : 1100, rng = makeRng(2), geo = this.v.snow ? new THREE.OctahedronGeometry(0.045) : new THREE.BoxGeometry(0.012, 0.85, 0.012);
    this.drops = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: this.v.snow ? 0xffffff : 0xbfd2dc, transparent: true, opacity: this.v.snow ? 0.95 : 0.4 }), n);
    this.drops.frustumCulled = false;
    this.dropP = Array.from({ length: n }, () => [(rng() - 0.5) * 54, rng() * 18, (rng() - 0.5) * 44, 0.7 + rng() * 0.6]);
    this.scene.add(this.drops);
  }

  update(t, dt, b, look) {
    const o = this.ball, dx = b.x - o.position.x, dz = b.z - o.position.z, d = Math.hypot(dx, dz);
    if (d > 0.001 && d < 3) { this.spinQ.setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / 0.155); o.quaternion.premultiply(this.spinQ); }
    o.position.set(b.x, b.y + 0.045, b.z);
    this.sun.target.position.set(look.x, 0, look.z);
    this.sun.position.set(look.x, 0, look.z).add(this.sunDir);
    this.sun.target.updateMatrixWorld();
    this.cheer = Math.max(0, this.cheer - dt * 0.16);
    if (this.crowdU) { this.crowdU.t.value = t; this.crowdU.up.value = Math.min(1, this.cheer); }
    if (this.drops) {
      const m = new THREE.Matrix4(), snow = this.v.snow;
      this.dropP.forEach((p, i) => {
        p[1] -= dt * p[3] * (snow ? 2.2 : 21);
        if (snow) p[0] += Math.sin(t + i) * dt * 0.8;
        if (p[1] < 0) p[1] += 18;
        m.makeTranslation(look.x + ((p[0] - look.x) % 54 + 81) % 54 - 27, p[1], look.z + ((p[2] - look.z) % 44 + 66) % 44 - 16);
        this.drops.setMatrixAt(i, m);
      });
      this.drops.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) if (![TIN, MATTE, GLOW].includes(m)) { if (m.map) m.map.dispose(); m.dispose(); } });
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
  }
}
