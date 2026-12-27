// Four invented venues around one regulation court (23.77 m x 8.23 m singles).

const LOOKS = {
  harbour: { inn: '#6b3570', out: '#dc9350', line: '#ffffff', wall: '#3a1d47', sky: ['#2f86d8', '#a9dcf5', '#fff0d8'], sun: '#fff2d6', si: 1.55, amb: ['#cfe8ff', '#b07c58', 0.52], dir: [-14, 24, 9], fog: '#cfe9f6', seat: ['#5c2f6b', '#e59a4e'] },
  cypress: { inn: '#c4592f', out: '#b44f29', line: '#fbf6ea', wall: '#24513f', sky: ['#4f7fc0', '#f3c795', '#ffe6bd'], sun: '#ffd9a0', si: 1.6, amb: ['#ffe9d2', '#a4532f', 0.5], dir: [-20, 15, 7], fog: '#f1cfa6', seat: ['#e9ddc4', '#24513f'] },
  lawn: { inn: '#5f9e3c', out: '#4d8a35', line: '#ffffff', wall: '#1d3b2a', sky: ['#4b95dc', '#c6e4f2', '#f2f7ef'], sun: '#fff8e6', si: 1.5, amb: ['#d9efff', '#6b8a48', 0.55], dir: [12, 26, 10], fog: '#d4ebf0', seat: ['#1d3b2a', '#d8c79a'] },
  skyline: { inn: '#17766f', out: '#1b2458', line: '#ffffff', wall: '#0f1433', sky: ['#070a1e', '#1b1f4d', '#5a2f63'], sun: '#eef3ff', si: 1.6, amb: ['#8fa0ff', '#2a2f66', 0.6], dir: [8, 28, 10], fog: '#1a1c45', seat: ['#232a66', '#ff4f8b'], night: true }
};

const paint = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
const asTex = c => { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

class Stadium {
  constructor(venue) {
    this.venue = venue;
    this.L = LOOKS[venue.id];
    this.scene = new THREE.Scene();
    this.g = new THREE.Group();      // turned half round when players change ends
    this.scene.add(this.g);
    this.r = seeded(venue.id.length * 97 + 11);
    this.excite = { value: 0 };
    this.clock = { value: 0 };
    this.sky(); this.light(); this.court(); this.net(); this.walls(); this.stands(); this.officials(); this.beyond(); this.marks();
  }

  add(geo, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(geo, typeof mat === 'string' ? new THREE.MeshStandardMaterial({ color: mat, roughness: o.rough === undefined ? 0.85 : o.rough }) : mat);
    m.position.set(x, y, z);
    m.castShadow = o.cast !== false; m.receiveShadow = o.get !== false;
    this.g.add(m);
    return m;
  }

  sky() {
    const [a, b, c] = this.L.sky, night = this.L.night, r = this.r;
    const t = asTex(paint(1024, 512, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h * 0.56); q.addColorStop(0, a); q.addColorStop(0.72, b); q.addColorStop(1, c);
      g.fillStyle = q; g.fillRect(0, 0, w, h);
      if (night) { for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.8})`; g.fillRect(r() * w, r() * h * 0.42, 1.3, 1.3); } }
      else for (let i = 0; i < 26; i++) {
        const x = r() * w, y = h * (0.2 + r() * 0.24), s = 18 + r() * 40;
        for (let k = 0; k < 12; k++) { const px = x + (r() - 0.5) * s * 3.4, py = y + (r() - 0.6) * s * 0.4, R = s * (0.3 + r() * 0.5), z = g.createRadialGradient(px, py, 0, px, py, R); z.addColorStop(0, 'rgba(255,255,255,.34)'); z.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = z; g.fillRect(px - R, py - R, R * 2, R * 2); }
      }
    }));
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(420, 32, 18), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false })));
    this.scene.fog = new THREE.Fog(this.L.fog, 90, 420);
  }

  light() {
    const L = this.L, s = new THREE.DirectionalLight(L.sun, L.si);
    s.position.set(...L.dir).multiplyScalar(1.6);
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -13, right: 13, top: 20, bottom: -20, near: 5, far: 90 });
    s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02; s.shadow.radius = 2.5;
    this.g.add(s, s.target);
    this.scene.add(new THREE.HemisphereLight(L.amb[0], L.amb[1], L.amb[2]));
    if (L.night) { const f = new THREE.DirectionalLight('#aebcff', 0.9); f.position.set(-14, 22, -12); this.g.add(f); }
  }

  court() {
    const L = this.L, id = this.venue.id, r = this.r, W = 20, H = 38, px = 54;
    const t = asTex(paint(W * px, H * px, (g, w, h) => {
      const X = m => (m + W / 2) * px, Z = m => (m + H / 2) * px;
      g.fillStyle = L.out; g.fillRect(0, 0, w, h);
      g.fillStyle = L.inn;
      if (id === 'harbour' || id === 'skyline') g.fillRect(X(-5.485), Z(-11.885), 10.97 * px, 23.77 * px);
      if (id === 'lawn') {
        // Mown stripes, then the wear behind each baseline.
        for (let i = -10; i < 10; i++) { g.fillStyle = i & 1 ? '#64a53f' : '#549338'; g.fillRect(X(i), 0, px, h); }
        for (const s of [-1, 1]) for (let i = 0; i < 420; i++) { const x = (r() + r() + r() - 1.5) * 3.4, z = s * (12.1 + (r() + r() - 1) * 1.0), R = (0.15 + r() * 0.4) * px, q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), R); q.addColorStop(0, 'rgba(186,160,98,.2)'); q.addColorStop(1, 'rgba(186,160,98,0)'); g.fillStyle = q; g.fillRect(X(x) - R, Z(z) - R, R * 2, R * 2); }
      }
      if (id === 'cypress') {
        for (let i = 0; i < 160; i++) { const x = r() * w, y = r() * h, R = 40 + r() * 160, q = g.createRadialGradient(x, y, 0, x, y, R), d = r() < 0.5; q.addColorStop(0, d ? 'rgba(110,42,18,.12)' : 'rgba(238,150,100,.10)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2); }
        // Drag-mat strokes and slide marks.
        g.lineWidth = 1; for (let i = 0; i < 420; i++) { g.strokeStyle = `rgba(255,205,170,${0.03 + r() * 0.05})`; const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 20, h * 0.3, x - 20, h * 0.6, x + 6, h); g.stroke(); }
        for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(110,40,16,.2)'; g.lineWidth = 4 + r() * 4; const x = X((r() - 0.5) * 8), y = Z((r() < 0.5 ? -1 : 1) * (11.4 + r() * 2.4)); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 14); g.stroke(); }
      }
      // Fine grain so the surface never looks flat.
      for (let i = 0; i < 90000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.055)' : 'rgba(255,255,255,.05)'; g.fillRect(r() * w, r() * h, 2, 2); }
      // Doubles alleys sit a shade darker behind the singles court.
      g.fillStyle = 'rgba(0,0,0,.05)'; for (const s of [-5.485, 4.115]) g.fillRect(X(s), Z(-11.885), 1.37 * px, 23.77 * px);
    }));
    const m = this.add(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: id === 'skyline' ? 0.55 : 0.95 }), 0, 0, 0, { cast: false });
    m.renderOrder = -2;
    const mat = new THREE.MeshStandardMaterial({ color: L.line, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const line = (x, z, w, d) => this.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat, x, 0.003, z, { cast: false });
    // Outer edges of the lines are the court measurements, as in the rules.
    for (const s of [-1, 1]) {
      line(0, s * (11.885 - 0.05), 10.97, 0.10); line(0, s * (6.4 - 0.025), 8.23, 0.05); line(0, s * (11.885 - 0.15), 0.05, 0.10);
      line(s * (4.115 - 0.025), 0, 0.05, 23.77); line(s * (5.485 - 0.025), 0, 0.05, 23.77);
    }
    line(0, 0, 0.05, 12.8);
  }

  net() {
    const c = paint(512, 64, (g, w, h) => { g.strokeStyle = 'rgba(16,18,22,.92)'; g.lineWidth = 2.4; for (let x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } });
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(4, 1); t.anisotropy = 8;
    const sag = (y0, y1, n = 24) => { const p = [], uv = [], ix = []; for (let i = 0; i <= n; i++) { const x = -6.1 + 12.2 * i / n, top = netHeight(x); p.push(x, y0(top), 0, x, y1(top), 0); uv.push(i / n, 1, i / n, 0); if (i < n) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const mesh = new THREE.Mesh(sag(h => h - 0.05, () => 0.01), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false })); this.netMesh = mesh; this.g.add(mesh);
    const tape = new THREE.Mesh(sag(h => h, h => h - 0.07), new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.9 })); tape.castShadow = true; this.g.add(tape);
    this.add(new THREE.BoxGeometry(0.05, 0.914, 0.012), '#ffffff', 0, 0.457, 0);
    for (const s of [-1, 1]) { this.add(new THREE.CylinderGeometry(0.045, 0.045, 1.1, 14), this.L.wall, s * 6.1, 0.55, 0); this.add(new THREE.CylinderGeometry(0.018, 0.018, 1.07, 8), '#ffffff', s * 5.03, 0.535, 0.03); }
  }

  walls() {
    const L = this.L, V = this.venue;
    const board = (words, w, side) => asTex(paint(2048, 128, (g, cw, ch) => {
      g.fillStyle = L.wall; g.fillRect(0, 0, cw, ch);
      g.fillStyle = L.seat[1]; g.fillRect(0, ch - 10, cw, 10);
      g.fillStyle = '#ffffff'; g.font = '600 62px "Familjen Grotesk", "Trebuchet MS", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      words.forEach((s, i) => g.fillText(s, cw * (i + 0.5) / words.length, ch / 2 - 2));
    }));
    const ends = board(['Tramline', V.name, 'Tramline'], 19), sides = board([V.name, 'Tramline', V.kind, 'Tramline', V.name], 37);
    const wall = (tex, w, x, z, ry) => { const b = this.add(new THREE.BoxGeometry(w, 1.15, 0.16), [L.wall, L.wall, L.wall, L.wall, 0, 0].map(q => q ? new THREE.MeshStandardMaterial({ color: q }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })), x, 0.575, z); b.rotation.y = ry; };
    for (const s of [-1, 1]) { wall(ends, 19, 0, s * 18.45, s > 0 ? Math.PI : 0); wall(sides, 37, s * 9.45, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2); }
    this.add(new THREE.PlaneGeometry(170, 170).rotateX(-Math.PI / 2), V.id === 'lawn' ? '#4f8d38' : V.id === 'cypress' ? '#a98b5f' : L.night ? '#141736' : '#c7a578', 0, -0.03, 0, { cast: false });
  }

  stands() {
    const L = this.L, r = this.r, seats = [], steps = [];
    const rowsSide = 13, rowsEnd = 10, rise = 0.46, deep = 0.82;
    // Each block: rows of seats along one wall.
    const block = (len, rows, place, gap) => {
      for (let k = 0; k < rows; k++) {
        const y = 0.75 + k * rise, d = 0.7 + k * deep;
        steps.push([place(0, d), len + k * 0.8, y]);
        const n = Math.floor((len + k * 0.8) / 0.62);
        for (let i = 0; i < n; i++) { const u = (i + 0.5) / n - 0.5, a = u * (len + k * 0.8); if (Math.abs(((a + 200) % gap) - gap / 2) < 0.55) continue; seats.push([place(a, d), y]); }
      }
    };
    const P = (x, z, ry) => ({ x, z, ry });
    for (const s of [-1, 1]) {
      block(35, rowsSide, (a, d) => P(s * (9.6 + d), a, s > 0 ? Math.PI / 2 : -Math.PI / 2), 8.6);
      block(18, rowsEnd, (a, d) => P(a, s * (18.6 + d), s > 0 ? 0 : Math.PI), 9);
    }
    const stepMat = new THREE.MeshStandardMaterial({ color: L.seat[0], roughness: 0.9 });
    for (const [p, len, y] of steps) { const m = this.add(new THREE.BoxGeometry(len, y, deep), stepMat, p.x, y / 2 - 0.02, p.z, { cast: false }); m.rotation.y = p.ry; }
    // The crowd: two instanced meshes, bobbing in the shader when something happens.
    const full = seats.filter(() => r() < 0.9), N = full.length;
    const body = new THREE.LatheGeometry([[0.19, 0.02], [0.17, 0.2], [0.17, 0.36], [0.225, 0.5], [0.19, 0.6], [0.05, 0.655]].map(q => new THREE.Vector2(...q)), 8); body.scale(1, 1, 0.72);
    const headG = new THREE.SphereGeometry(0.115, 8, 6); headG.translate(0, 0.74, 0);
    const hairG = new THREE.SphereGeometry(0.124, 8, 5, 0, Math.PI * 2, 0, 1.5); hairG.translate(0, 0.765, 0.015);
    const phase = new Float32Array(N).map(() => r());
    const jump = mat => { mat.onBeforeCompile = s => { s.uniforms.uEx = this.excite; s.uniforms.uT = this.clock; s.vertexShader = 'attribute float ph; uniform float uEx, uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float on = step(ph, uEx); transformed.y += on * (0.12 + abs(sin(uT * (7.0 + ph * 5.0) + ph * 40.0)) * 0.17); transformed.x += sin(uT * 1.3 + ph * 50.0) * 0.012;'); }; return mat; };
    const mk = geo => { const g = geo.clone(); g.setAttribute('ph', new THREE.InstancedBufferAttribute(phase, 1)); const m = new THREE.InstancedMesh(g, jump(new THREE.MeshLambertMaterial({ color: '#ffffff' })), N); m.frustumCulled = false; this.g.add(m); return m; };
    const B = mk(body), H = mk(headG), Hr = mk(hairG), o = new THREE.Object3D(), c = new THREE.Color();
    const tops = L.night ? ['#ff4f8b', '#5ce1e6', '#f4f4ff', '#3949ab', '#ffc21a', '#26306e', '#8e5bd6'] : ['#ffffff', '#f7d6a8', '#e4572e', '#2e6fd8', '#f2c230', '#5a9e6f', '#e58aa8', '#2b2f45', '#9fc9e8', '#fff3dd'];
    const skins = ['#f0c8a6', '#d9a27a', '#b57c52', '#8a5a3a', '#5e3d28'], hairs = ['#1b1512', '#3a2418', '#6b4527', '#c9a25a', '#8d8d92', '#f3f0e6', '#c43d2f'];
    full.forEach(([p, y], i) => {
      o.position.set(p.x + (r() - 0.5) * 0.08, y, p.z + (r() - 0.5) * 0.08); o.rotation.y = p.ry + (r() - 0.5) * 0.5; o.scale.setScalar(0.9 + r() * 0.2); o.updateMatrix();
      for (const m of [B, H, Hr]) m.setMatrixAt(i, o.matrix);
      B.setColorAt(i, c.set(tops[Math.floor(r() * tops.length)]).convertSRGBToLinear()); H.setColorAt(i, c.set(skins[Math.floor(r() * 5)]).convertSRGBToLinear()); Hr.setColorAt(i, c.set(hairs[Math.floor(r() * hairs.length)]).convertSRGBToLinear());
    });
    // Rear wall and rim
    const hS = 0.75 + rowsSide * rise + 1.1, hE = 0.75 + rowsEnd * rise + 1.1;
    for (const s of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.3, hS, 46), L.wall, s * (9.6 + 0.7 + rowsSide * deep), hS / 2, 0, { cast: false });
      this.add(new THREE.BoxGeometry(27, hE, 0.3), L.wall, 0, hE / 2, s * (18.6 + 0.7 + rowsEnd * deep), { cast: false });
    }
    this.boardMesh();
  }

  boardMesh() {
    // A big screen above each end stand.
    this.screenC = paint(512, 200, () => {});
    this.screenT = asTex(this.screenC);
    for (const s of [-1, 1]) {
      const m = this.add(new THREE.PlaneGeometry(9, 3.5), new THREE.MeshBasicMaterial({ map: this.screenT, toneMapped: false }), 0, 8.4, s * 27.6, { cast: false, get: false }); m.rotation.y = s > 0 ? Math.PI : 0;
      this.add(new THREE.BoxGeometry(9.5, 4, 0.3), '#101218', 0, 8.4, s * 27.85, { cast: false });
      for (const x of [-3.6, 3.6]) this.add(new THREE.BoxGeometry(0.25, 6.6, 0.25), '#2a2d36', x, 4, s * 28, { cast: false });
    }
    this.board(['', ''], ['', ''], ['', ''], -1);
  }

  board(names, games, pts, server) {
    const g = this.screenC.getContext('2d');
    g.fillStyle = '#0d1020'; g.fillRect(0, 0, 512, 200);
    g.textBaseline = 'middle';
    names.forEach((n, i) => {
      const y = 56 + i * 88;
      g.font = '600 46px "Familjen Grotesk", "Trebuchet MS", sans-serif'; g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.fillText(n, 52, y);
      if (server === i) { g.fillStyle = '#d9f23a'; g.beginPath(); g.arc(28, y, 9, 0, 7); g.fill(); }
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.fillText(games[i], 366, y); g.fillStyle = '#d9f23a'; g.fillText(pts[i], 452, y);
    });
    this.screenT.needsUpdate = true;
  }

  officials() {
    const L = this.L;
    // Umpire's chair by the net post
    const cx = -7.3;
    for (const [x, z] of [[-0.4, -0.35], [0.4, -0.35], [-0.4, 0.35], [0.4, 0.35]]) this.add(new THREE.CylinderGeometry(0.03, 0.03, 1.85, 8), '#e8e4da', cx + x, 0.92, z);
    this.add(new THREE.BoxGeometry(0.9, 0.06, 0.8), L.wall, cx, 1.85, 0); this.add(new THREE.BoxGeometry(0.07, 0.75, 0.75), L.wall, cx - 0.42, 2.2, 0);
    for (let i = 0; i < 4; i++) this.add(new THREE.BoxGeometry(0.04, 0.04, 0.66), '#e8e4da', cx + 0.42, 0.35 + i * 0.4, 0);
    this.sitter(cx - 0.1, 1.86, 0, Math.PI / 2, '#23304f', true);
    // Benches at the changeover
    for (const s of [-1, 1]) { this.add(new THREE.BoxGeometry(0.5, 0.07, 1.7), '#e8e4da', -8.4, 0.46, s * 2.7); for (const z of [-0.7, 0.7]) this.add(new THREE.BoxGeometry(0.4, 0.44, 0.07), '#8d8f98', -8.4, 0.22, s * 2.7 + z); this.add(new THREE.BoxGeometry(0.34, 0.34, 0.75), s > 0 ? L.seat[1] : '#ffffff', -8.35, 0.17, s * 4.1); }
    // Line judges and ball crew
    for (const [x, z, ry] of [[-4.1, -17.6, Math.PI], [4.1, -17.6, Math.PI], [-4.1, 17.6, 0], [4.1, 17.6, 0], [8.8, 11.8, Math.PI / 2], [8.8, -11.8, Math.PI / 2]]) this.stander(x, z, ry, '#2d3a5e', '#e9e3d2', false);
    for (const [x, z, ry] of [[5.9, 0.6, Math.PI / 2], [-5.9, -0.7, -Math.PI / 2]]) this.stander(x, z, ry, L.seat[1], '#22252f', true);
  }

  stander(x, z, ry, top, bottom, low) {
    const r = this.r, sk = ['#f0c8a6', '#b57c52', '#8a5a3a'][Math.floor(r() * 3)], g = new THREE.Group();
    const M = (geo, c, a, b, d) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); m.position.set(a, b, d); m.castShadow = true; g.add(m); return m; };
    const y = low ? -0.42 : 0;
    for (const s of [-1, 1]) { if (low) { M(new THREE.CylinderGeometry(0.075, 0.06, 0.45, 8), bottom, s * 0.12, 0.42, -0.18).rotation.x = 1.35; M(new THREE.CylinderGeometry(0.055, 0.04, 0.42, 8), sk, s * 0.12, 0.21, -0.36); } else M(new THREE.CylinderGeometry(0.075, 0.055, 0.86, 8), bottom, s * 0.1, 0.43, 0);
      const arm = M(new THREE.CylinderGeometry(0.04, 0.035, 0.52, 8), low ? sk : top, s * 0.21, 1.12 + y, -0.13); arm.rotation.x = 0.75; }
    const t = M(new THREE.CylinderGeometry(0.19, 0.14, 0.58, 12), top, 0, 1.12 + y, 0); t.scale.z = 0.65; if (!low) t.rotation.x = -0.18;
    M(new THREE.SphereGeometry(0.11, 14, 12), sk, 0, 1.55 + y, -0.06); M(new THREE.SphereGeometry(0.118, 14, 8, 0, 6.3, 0, 1.4), low ? top : '#ffffff', 0, 1.58 + y, -0.05);
    g.position.set(x, 0, z); g.rotation.y = ry; this.g.add(g);
  }

  sitter(x, y, z, ry, top, hat) {
    const g = new THREE.Group(), M = (geo, c, a, b, d, rx = 0) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); m.position.set(a, b, d); m.rotation.x = rx; m.castShadow = true; g.add(m); };
    M(new THREE.CylinderGeometry(0.2, 0.15, 0.6, 12), top, 0, 0.36, 0); M(new THREE.SphereGeometry(0.115, 14, 12), '#d9a27a', 0, 0.82, -0.02);
    for (const s of [-1, 1]) { M(new THREE.CylinderGeometry(0.08, 0.07, 0.48, 8), '#e9e3d2', s * 0.11, 0.1, -0.24, Math.PI / 2); M(new THREE.CylinderGeometry(0.06, 0.05, 0.48, 8), '#e9e3d2', s * 0.11, -0.13, -0.47); }
    if (hat) { M(new THREE.CylinderGeometry(0.115, 0.125, 0.1, 16), '#f3ead2', 0, 0.92, -0.02); M(new THREE.CylinderGeometry(0.22, 0.22, 0.014, 20), '#f3ead2', 0, 0.88, -0.02); }
    g.position.set(x, y, z); g.rotation.y = -ry; this.g.add(g);
  }

  inst(geo, mat, items) {
    const m = new THREE.InstancedMesh(geo, mat, items.length), o = new THREE.Object3D(), c = new THREE.Color();
    items.forEach((it, i) => { o.position.set(it.x, it.y, it.z); o.scale.set(it.sx || it.s || 1, it.sy || it.s || 1, it.sz || it.s || 1); o.rotation.y = it.ry || 0; o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (it.c) m.setColorAt(i, c.set(it.c).convertSRGBToLinear()); });
    m.frustumCulled = false; this.g.add(m); return m;
  }

  beyond() {
    const id = this.venue.id, r = this.r, ring = (n, a, b) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2 + r() * 0.05, d = a + r() * (b - a); return { x: Math.sin(t) * d, z: Math.cos(t) * d }; });
    const lam = o => new THREE.MeshLambertMaterial({ color: '#ffffff', ...o });
    if (id === 'cypress') {
      this.inst(new THREE.SphereGeometry(1, 9, 9), lam(), ring(120, 40, 66).map(p => ({ ...p, y: 6.5, sx: 1.4, sz: 1.4, sy: 6 + r() * 3.5, c: ['#254a2c', '#2f5a35', '#1f3f28'][Math.floor(r() * 3)] })));
      const h = ring(34, 78, 120); this.inst(new THREE.BoxGeometry(1, 1, 1), lam(), h.map(p => ({ ...p, y: 6, sx: 9 + r() * 6, sy: 13 + r() * 9, sz: 9 + r() * 5, ry: r() * 3, c: ['#f0d3a6', '#e8b787', '#f6e3c3', '#dd9f77'][Math.floor(r() * 4)] })));
      this.inst(new THREE.ConeGeometry(1, 1, 4), lam(), h.map(p => ({ ...p, y: 16, sx: 10, sy: 5, sz: 10, ry: 0.78, c: '#b3512f' })));
      this.inst(new THREE.SphereGeometry(1, 16, 10), lam({ fog: true }), ring(16, 190, 260).map(p => ({ ...p, y: -8, sx: 70, sy: 44 + r() * 20, sz: 60, c: '#8ea27c' })));
    } else if (id === 'lawn') {
      const t = ring(90, 42, 80); this.inst(new THREE.CylinderGeometry(0.3, 0.45, 5, 7), lam(), t.map(p => ({ ...p, y: 2.5, c: '#5d4631' })));
      this.inst(new THREE.IcosahedronGeometry(1, 1), lam({ flatShading: true }), t.flatMap(p => [0, 1, 2].map(k => ({ x: p.x + (r() - 0.5) * 3.4, z: p.z + (r() - 0.5) * 3.4, y: 7 + k * 1.7 + r(), s: 3.4 - k * 0.5 + r(), c: ['#4d8f3d', '#5fa348', '#3f7d38', '#79b254'][Math.floor(r() * 4)] }))));
      this.inst(new THREE.IcosahedronGeometry(0.32, 0), lam(), t.flatMap(p => [0, 1, 2, 3, 4].map(() => ({ x: p.x + (r() - 0.5) * 6, z: p.z + (r() - 0.5) * 6, y: 6 + r() * 5, c: '#e0452e' }))));
      this.add(new THREE.BoxGeometry(30, 9, 9), '#f4efe2', 0, 5, -50, { cast: false }); const roof = this.add(new THREE.CylinderGeometry(0.1, 9.5, 6, 4), '#7b4a35', 0, 12.4, -50, { cast: false }); roof.rotation.y = Math.PI / 4; roof.scale.x = 2.3;
    } else if (id === 'harbour') {
      this.add(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f86b5', roughness: 0.25, metalness: 0.1 }), 0, -0.9, 0, { cast: false, get: false });
      const b = ring(46, 60, 100); this.inst(new THREE.CylinderGeometry(0.12, 0.16, 1, 6), lam(), b.map(p => ({ ...p, y: 9, sy: 20, c: '#f4efe6' })));
      const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0.55, 0, 0], 3)); sail.computeVertexNormals();
      this.inst(sail, lam({ side: THREE.DoubleSide }), b.map(p => ({ ...p, y: 3.5, sx: 11, sy: 15, ry: r() * 6, c: ['#ffffff', '#ffe2b8', '#e4572e', '#7a3b78', '#ffd166'][Math.floor(r() * 5)] })));
      this.inst(new THREE.SphereGeometry(1, 16, 8), lam(), ring(14, 230, 300).map(p => ({ ...p, y: -14, sx: 75, sy: 40 + r() * 14, sz: 60, c: '#6fa39a' })));
    } else {
      const lit = asTex(paint(128, 256, (g, w, h) => { g.fillStyle = '#10142e'; g.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) if (r() < 0.46) { g.fillStyle = ['#ffd88a', '#fff1c9', '#8fd3ff', '#ff9ecb'][Math.floor(r() * 4)]; g.globalAlpha = 0.35 + r() * 0.65; g.fillRect(x, y, 5, 6); g.globalAlpha = 1; } }));
      this.inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ map: lit, fog: true }), ring(110, 60, 190).map(p => { const h = 26 + r() * 62; return { ...p, y: h / 2 - 20, sx: 10 + r() * 12, sy: h, sz: 10 + r() * 12, ry: Math.floor(r() * 4) * 0.4 }; }));
    }
    if (this.L.night) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this.add(new THREE.CylinderGeometry(0.16, 0.24, 17, 8), '#30364f', sx * 21.5, 8.5, sz * 21, { cast: false });
      const p = this.add(new THREE.PlaneGeometry(4.6, 2.4), new THREE.MeshBasicMaterial({ color: '#f8fbff', side: THREE.DoubleSide, toneMapped: false }), sx * 21.2, 17.4, sz * 20.7, { cast: false, get: false }); p.lookAt(0, 0, 0);
    }
  }

  // Where balls landed. Clay keeps them; elsewhere they show only for a close call.
  marks() {
    this.markMat = new THREE.MeshBasicMaterial({ color: this.venue.id === 'cypress' ? '#7c3216' : '#101018', transparent: true, opacity: this.venue.id === 'cypress' ? 0.55 : 0.5, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, depthWrite: false });
    this.markPool = Array.from({ length: 36 }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.036, 20).rotateX(-Math.PI / 2), this.markMat); m.visible = false; m.position.y = 0.005; this.scene.add(m); return m; });
    this.markN = 0;
  }

  mark(x, z, vx, vz, force) {
    if (this.venue.id !== 'cypress' && !force) return null;
    const m = this.markPool[this.markN++ % this.markPool.length], v = Math.hypot(vx, vz);
    m.visible = true; m.position.x = x; m.position.z = z; m.rotation.y = Math.atan2(vx, vz); m.scale.set(1, 1, 1 + Math.min(1.4, v * 0.05));
    return m;
  }

  sweep() { for (const m of this.markPool) m.visible = false; }
  ends(f) { this.g.rotation.y = f ? Math.PI : 0; }
  dispose() { this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } }); }
}
