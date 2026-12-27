// The people on the pitch: jointed figures, posed from what the match says they are doing.

function limb(r1, r2, len, n = 10) {        // rounded, tapered, hanging down from its joint
  const pts = [];
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r2, -len - Math.cos(a) * r2)); }
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1, Math.sin(a) * r1)); }
  pts[0].x = pts[pts.length - 1].x = 0.0001;
  return new THREE.LatheGeometry(pts, n);
}

function kitTexture(kit, num, name, keeper) {
  const [pat, a, b] = kit;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d'), W = 512, H = 256;
  g.fillStyle = a;
  g.fillRect(0, 0, W, H);
  g.fillStyle = b;
  if (pat === 'hoops') for (let i = 0; i < 4; i++) g.fillRect(0, i * 64 + 16, W, 30);
  if (pat === 'stripes') for (let i = 0; i < 8; i++) g.fillRect(i * 64 + 16, 0, 32, H);
  if (pat === 'pin') for (let i = 0; i < 24; i++) g.fillRect(i * 21.33 + 9, 0, 3, H);
  if (pat === 'halves') g.fillRect(W / 2, 0, W / 2, H);
  if (pat === 'band') g.fillRect(0, 84, W, 52);
  if (pat === 'quarters') { g.fillRect(0, 0, W / 4, H / 2); g.fillRect(W / 2, 0, W / 4, H / 2); g.fillRect(W / 4, H / 2, W / 4, H / 2); g.fillRect(W * 0.75, H / 2, W / 4, H / 2); }
  if (pat === 'sash') for (const s of [-W / 2, 0, W / 2]) { g.beginPath(); g.moveTo(s + 100, 0); g.lineTo(s + 190, 0); g.lineTo(s + 420, H); g.lineTo(s + 330, H); g.fill(); }
  if (pat === 'chevron') for (const s of [0, 256, 512]) { g.beginPath(); g.moveTo(s - 128, 40); g.lineTo(s, 130); g.lineTo(s + 128, 40); g.lineTo(s + 128, 86); g.lineTo(s, 178); g.lineTo(s - 128, 86); g.fill(); }
  g.fillStyle = b;
  g.fillRect(0, 0, W, 12);
  // Number panel on the back
  const ink = new THREE.Color(a), lum = ink.r * 0.3 + ink.g * 0.59 + ink.b * 0.11, busy = !['plain', 'pin', 'sash'].includes(pat);
  if (busy) { g.fillStyle = a; g.fillRect(196, 40, 120, 168); }
  g.fillStyle = lum > 0.55 ? '#17151f' : '#ffffff';
  g.textAlign = 'center';
  g.font = '800 26px Barlow, Arial, sans-serif';
  if (name) g.fillText(name.toUpperCase().slice(0, 11), 256, 66, 118);
  g.font = '800 118px "Big Shoulders Display", Impact, Arial, sans-serif';
  g.fillText(num, 256, 178);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}

const gap = (a, b) => { const p = new THREE.Color(a), q = new THREE.Color(b); return Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b); };

// Away side changes if the shirts are too alike.
function kitsFor(home, away) {
  const h = home.kit, a = away.kit;
  let k = a;
  if (gap(h[1], k[1]) < 0.42) k = [a[0], a[2], a[1], a[1], a[2]];
  if (gap(h[1], k[1]) < 0.42) k = ['plain', gap(h[1], '#f6f3ea') > 0.6 ? '#f6f3ea' : '#1b2a4a', a[1], a[1], '#f6f3ea'];
  const keep = ['#d7e84a', '#f08bd2', '#43d1c0', '#f5a33a'].sort((x, y) => Math.min(gap(y, h[1]), gap(y, k[1])) - Math.min(gap(x, h[1]), gap(x, k[1])));
  return { kits: [h, k], keepers: keep };
}

class Crew {
  constructor(scene, match) {
    this.m = match;
    this.all = match.all;
    const N = this.all.length, { kits, keepers } = kitsFor(match.sides[0].club, match.sides[1].club), white = '#ffffff';
    this.kits = kits;
    const mat = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0, ...o });
    const inst = (geo, n) => { const im = new THREE.InstancedMesh(geo, mat(), n); im.castShadow = true; im.frustumCulled = false; scene.add(im); im.used = 0; return im; };
    const fuse = list => { const g = merge(list.map(q => [q, white])); g.deleteAttribute('color'); return g; };
    this.parts = {
      head: inst(fuse([ball(0.125, 16, 0, 0.17, 0.01, 0, 0, 0, 0.92, 1.16, 1), cyl(0.055, 0.065, 0.14, 10, 0, 0.02, 0), ball(0.024, 8, 0, 0.155, 0.135), ball(0.03, 6, 0.115, 0.165, 0), ball(0.03, 6, -0.115, 0.165, 0)]), N),
      eyes: inst(fuse([ball(0.016, 6, 0.045, 0.185, 0.122), ball(0.016, 6, -0.045, 0.185, 0.122)]), N),
      hips: inst(place(limb(0.155, 0.15, 0.1, 14), 0, 0.02, 0, 0, 0, 0, 1.12, 1, 0.78), N),
      sleeve: inst(limb(0.078, 0.068, 0.15), N * 2), arm: inst(limb(0.045, 0.04, 0.27), N * 2), fore: inst(fuse([limb(0.04, 0.032, 0.23), ball(0.045, 8, 0, -0.29, 0.01, 0, 0, 0, 0.8, 1.2, 1)]), N * 2),
      short: inst(limb(0.105, 0.1, 0.24), N * 2), thigh: inst(limb(0.082, 0.058, 0.41), N * 2), shin: inst(limb(0.062, 0.045, 0.38), N * 2),
      boot: inst(fuse([ball(0.055, 10, 0, -0.42, 0.055, 0, 0, 0, 0.88, 0.72, 2.1), cyl(0.05, 0.055, 0.1, 8, 0, -0.38, 0)]), N * 2)
    };
    this.hair = [
      fuse([place(new THREE.SphereGeometry(0.134, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0.185, -0.014, -0.25, 0, 0, 0.95, 1.12, 1.03)]),
      fuse([place(new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), 0, 0.2, -0.008, -0.2, 0, 0, 0.94, 1.05, 1)]),
      fuse([ball(0.165, 12, 0, 0.255, -0.035, 0, 0, 0, 1, 0.92, 1)]),
      fuse([place(new THREE.SphereGeometry(0.134, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0.185, -0.014, -0.3, 0, 0, 0.96, 1.1, 1.05), ball(0.062, 8, 0, 0.27, -0.13), ball(0.045, 8, 0, 0.17, -0.165, 0, 0, 0, 1, 1.8, 1)]),
      fuse([box(0.05, 0.07, 0.27, 0, 0.325, -0.02), place(new THREE.SphereGeometry(0.127, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.4), 0, 0.195, -0.01, -0.2, 0, 0, 0.94, 1.05, 1)])
    ].map(g => inst(g, N));
    // Shirt: a proper lathe so stripes and numbers wrap round it.
    const sp = [[0.15, -0.04], [0.158, 0.02], [0.15, 0.14], [0.165, 0.28], [0.188, 0.4], [0.186, 0.47], [0.15, 0.525], [0.075, 0.555], [0.05, 0.56]].map(q => new THREE.Vector2(...q));
    const torso = place(new THREE.LatheGeometry(sp, 22), 0, 0, 0, 0, 0, 0, 1.17, 1, 0.72);
    torso.computeVertexNormals();
    this.rigs = this.all.map(p => {
      const gk = p.role === 'GK', kit = gk ? ['plain', keepers[p.team], '#17151f', '#17151f', keepers[p.team]] : kits[p.team];
      const o = () => new THREE.Object3D(), r = { root: o(), hips: o(), chest: o(), head: o(), kit, tex: kitTexture(kit, p.num, p.name, gk) };
      r.root.rotation.order = 'YXZ';
      r.root.add(r.hips);
      r.hips.add(r.chest);
      r.chest.position.y = 0.1;
      r.head.position.y = 0.555;
      r.chest.add(r.head);
      for (const s of [0, 1]) {
        const k = s ? 1 : -1, sh = o(), el = o(), th = o(), kn = o();
        sh.position.set(k * 0.205, 0.455, 0);
        el.position.y = -0.28;
        sh.add(el);
        r.chest.add(sh);
        th.position.set(k * 0.088, -0.04, 0);
        kn.position.y = -0.43;
        th.add(kn);
        r.hips.add(th);
        r['sh' + s] = sh; r['el' + s] = el; r['th' + s] = th; r['kn' + s] = kn;
      }
      r.shirt = new THREE.Mesh(torso, mat({ map: r.tex }));
      r.shirt.castShadow = true;
      r.shirt.frustumCulled = false;
      r.shirt.matrixAutoUpdate = false;
      scene.add(r.shirt);
      r.bend = 0;
      return r;
    });
    const col = new THREE.Color(), set = (im, i, c) => im.setColorAt(i, col.copy(lin(c)));
    const cuts = [0, 0, 0, 0, 0], P = this.parts;
    this.all.forEach((p, i) => {
      const r = this.rigs[i], k = r.kit, gl = p.role === 'GK' ? '#ffffff' : p.skin;
      set(P.head, i, p.skin); set(P.eyes, i, '#17151f'); set(P.hips, i, k[3]);
      for (const s of [0, 1]) { const j = i * 2 + s; set(P.sleeve, j, k[1]); set(P.arm, j, p.role === 'GK' ? k[1] : p.skin); set(P.fore, j, p.role === 'GK' ? gl : p.skin); set(P.short, j, k[3]); set(P.thigh, j, p.skin); set(P.shin, j, k[4]); set(P.boot, j, ['#f6f3ea', '#17151f', '#ff6a4d', '#57c7ff', '#d7e84a'][(p.num + p.team) % 5]); }
      r.cut = p.cut;
      r.cutAt = cuts[p.cut]++;
      set(this.hair[p.cut], r.cutAt, p.hair);
    });
    this.hair.forEach((h, i) => { h.count = cuts[i]; });
    this.scale = 1.16;
  }

  // q: { x, z, y, face, stride, sp, act, actT, side, slide, high, mood }
  pose(i, q, t, dt) {
    const r = this.rigs[i], p = this.all[i], ph = q.stride * 1.62, A = smooth(0.2, 6.5, q.sp), sn = Math.sin(ph), cs = Math.cos(ph), ease = 1 - Math.exp(-dt * 16);
    const a = { rx: 0, rz: 0, ry: 0, y: 0, hy: 0.93 - A * 0.05 + Math.abs(cs) * A * 0.05, lean: 0.05 + A * 0.2, twist: sn * A * 0.18, side: 0, head: -A * 0.12,
      th0: sn * A * 0.98 - A * 0.18, th1: -sn * A * 0.98 - A * 0.18, kn0: 0.1 + A * 1.55 * Math.max(0, -cs) + A * 0.12, kn1: 0.1 + A * 1.55 * Math.max(0, cs) + A * 0.12,
      sh0: -sn * A * 0.85 + 0.05, sh1: sn * A * 0.85 + 0.05, so0: 0.14 + A * 0.08, so1: 0.14 + A * 0.08, el0: -0.25 - A * 1.15, el1: -0.25 - A * 1.15 };
    if (A < 0.15) { const b = Math.sin(t * 1.7 + i) * 0.02; a.hy += b * 0.4 - 0.015; a.lean += b; a.th0 -= 0.09; a.th1 += 0.02; a.kn0 += 0.14; a.kn1 += 0.05; }
    let snap = false;
    const u = q.actT, k = v => clamp(v, 0, 1);
    if (q.act === 'kick') { const w = smooth(0, 0.07, u) * (1 - smooth(0.16, 0.32, u)); a.th1 = lerp(0.75, -1.45, smooth(0, 0.09, u)) * (0.35 + 0.65 * w) + a.th1 * 0.2; a.kn1 = lerp(1.2, 0.12, smooth(0, 0.08, u)); a.th0 = 0.12; a.kn0 = 0.28; a.sh0 = -0.9 * w; a.so0 = 0.9; a.sh1 = 0.7 * w; a.so1 = 0.7; a.lean = 0.02 - 0.14 * w; a.twist = -0.35 * w; snap = true; }
    if (q.act === 'throw') { const w = 1 - smooth(0, 0.16, u); a.sh0 = a.sh1 = lerp(-1.5, -3.2, w); a.so0 = a.so1 = 0.12; a.el0 = a.el1 = -0.5 * w - 0.1; a.lean = lerp(0.35, -0.2, w); snap = true; }
    if (q.act === 'hold') { a.sh0 = a.sh1 = -1.05; a.so0 = a.so1 = -0.12; a.el0 = a.el1 = -0.9; }
    if (q.act === 'over') { a.sh0 = a.sh1 = -3.0; a.so0 = a.so1 = 0.1; a.el0 = a.el1 = -0.6; }
    if (q.act === 'tackle') {
      const w = smooth(0, 0.12, u) * (1 - smooth(q.slide ? 0.8 : 0.35, q.slide ? 1.1 : 0.55, u));
      if (q.slide) { a.hy = lerp(a.hy, 0.2, w); a.lean = lerp(a.lean, -0.95, w); a.head = 0.6 * w; a.th1 = lerp(a.th1, -1.42, w); a.kn1 = lerp(a.kn1, 0.05, w); a.th0 = lerp(a.th0, -1.1, w); a.kn0 = lerp(a.kn0, 1.9, w); a.sh0 = 0.9 * w; a.so0 = 0.8 * w; a.sh1 = -0.4 * w; a.so1 = 1.2 * w; }
      else { a.hy -= 0.14 * w; a.th1 = lerp(a.th1, -1.0, w); a.kn1 = lerp(a.kn1, 0.2, w); a.th0 = lerp(a.th0, 0.45, w); a.kn0 = lerp(a.kn0, 0.8, w); a.so0 = a.so1 = 0.8 * w; }
      snap = true;
    }
    if (q.act === 'dive') {
      const w = smooth(0, 0.2, u), dir = -Math.sin(q.face) * q.side, up = Math.sin(k(u / 0.5) * Math.PI) * (q.high ? 0.75 : 0.22);
      a.rz = -dir * 1.4 * w; a.y = up + 0.16 * w; a.hy = lerp(a.hy, 0.3, w); a.sh0 = a.sh1 = -2.95 * w; a.so0 = a.so1 = 0.12; a.el0 = a.el1 = -0.12; a.lean = 0; a.th0 = -0.25 * w; a.th1 = 0.3 * w; a.kn0 = 0.7 * w; a.kn1 = 0.25; a.shift = dir * 0.35 * w; snap = true;
    }
    if (q.act === 'fall') { const w = smooth(0, 0.22, u) * (1 - smooth(0.8, 1.1, u)); a.rx = 1.4 * w; a.hy = lerp(a.hy, 0.2, w); a.y = 0.03; a.sh0 = a.sh1 = -2.4 * w; a.so0 = a.so1 = 0.5; a.kn0 = 0.9 * w; a.th0 = 0.1; snap = true; }
    if (q.act === 'head') { const w = smooth(0.1, 0.25, u); a.lean = lerp(-0.35, 0.45, w); a.head = lerp(-0.3, 0.3, w); a.so0 = a.so1 = 0.9; a.sh0 = a.sh1 = -0.4; a.el0 = a.el1 = -1.1; a.th0 = 0.25; a.kn0 = 1; a.th1 = 0.1; a.kn1 = 0.7; }
    if (q.act === 'trick') { a.ry = smooth(0, 0.34, u) * Math.PI * 2; a.so0 = a.so1 = 0.8; a.lean = 0.18; }
    if (q.act === 'beat') { a.lean = 0.35; a.side = 0.35 * Math.sin(u * 9); a.so0 = a.so1 = 1; a.hy -= 0.1; }
    if (q.mood === 1) { a.sh0 = a.sh1 = -0.2; a.so0 = a.so1 = 1.45; a.el0 = a.el1 = -0.1; a.lean = 0.12; a.head = -0.3; }
    if (q.mood === 2) { const j = Math.abs(Math.sin(t * 7 + i)); a.sh0 = a.sh1 = -2.8; a.so0 = a.so1 = 0.35; a.el0 = a.el1 = -0.3; if (q.sp < 2) { a.y = j * 0.28; a.kn0 = a.kn1 = 0.3; } }
    if (q.mood === 3) { a.head = 0.5; a.lean = 0.16; a.sh0 = a.sh1 = 0.1; a.so0 = a.so1 = 0.42; a.el0 = a.el1 = -1.5; }
    const z = snap ? Math.min(1, ease * 2.4) : ease, L = r.last || (r.last = { ...a });
    for (const key in a) L[key] = L[key] === undefined || key === 'ry' ? a[key] : L[key] + (a[key] - L[key]) * z;
    const S = this.scale * p.tall;
    r.root.position.set(q.x + (L.shift || 0) * Math.cos(q.face) * 0, (q.y || 0) + L.y, q.z);
    r.root.rotation.set(L.rx, q.face + L.ry, L.rz);
    r.root.scale.setScalar(S);
    r.hips.position.y = L.hy;
    r.hips.rotation.set(L.lean * 0.3, 0, L.side);
    r.chest.rotation.set(L.lean, L.twist, 0);
    r.head.rotation.set(L.head, -L.twist * 0.8, 0);
    r.th0.rotation.set(L.th0 - L.lean * 0.3, 0, -0.03);
    r.th1.rotation.set(L.th1 - L.lean * 0.3, 0, 0.03);
    r.kn0.rotation.x = L.kn0;
    r.kn1.rotation.x = L.kn1;
    r.sh0.rotation.set(L.sh0, 0, -L.so0);
    r.sh1.rotation.set(L.sh1, 0, L.so1);
    r.el0.rotation.x = L.el0;
    r.el1.rotation.x = L.el1;
    r.root.updateMatrixWorld(true);
    const P = this.parts;
    P.head.setMatrixAt(i, r.head.matrixWorld);
    P.eyes.setMatrixAt(i, r.head.matrixWorld);
    this.hair[r.cut].setMatrixAt(r.cutAt, r.head.matrixWorld);
    P.hips.setMatrixAt(i, r.hips.matrixWorld);
    r.shirt.matrix.copy(r.chest.matrixWorld);
    r.shirt.matrixWorldNeedsUpdate = true;
    for (const s of [0, 1]) {
      const j = i * 2 + s;
      P.sleeve.setMatrixAt(j, r['sh' + s].matrixWorld);
      P.arm.setMatrixAt(j, r['sh' + s].matrixWorld);
      P.fore.setMatrixAt(j, r['el' + s].matrixWorld);
      P.short.setMatrixAt(j, r['th' + s].matrixWorld);
      P.thigh.setMatrixAt(j, r['th' + s].matrixWorld);
      P.shin.setMatrixAt(j, r['kn' + s].matrixWorld);
      P.boot.setMatrixAt(j, r['kn' + s].matrixWorld);
    }
  }

  flush() { for (const k in this.parts) this.parts[k].instanceMatrix.needsUpdate = true; for (const h of this.hair) h.instanceMatrix.needsUpdate = true; }
}
