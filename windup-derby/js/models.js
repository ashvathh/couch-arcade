// Small modelling kit: primitives with baked colours, merged into single meshes.

const lin = hex => new THREE.Color(hex).convertSRGBToLinear();

function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  return geo;
}
const box = (w, h, d, ...at) => place(new THREE.BoxGeometry(w, h, d), ...at);
const cyl = (rt, rb, h, n, ...at) => place(new THREE.CylinderGeometry(rt, rb, h, n), ...at);
const ball = (r, n, ...at) => place(new THREE.SphereGeometry(r, n, Math.max(6, Math.round(n * 0.7))), ...at);
const ring = (r, t, n, ...at) => place(new THREE.TorusGeometry(r, t, 8, n), ...at);
const arc = (r, t, n, a, ...at) => place(new THREE.TorusGeometry(r, t, 8, n, a), ...at);

function slab(w, d, h, r, ...at) {           // rounded slab, lying flat
  const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2);
  s.absarc(-x, y, r, Math.PI / 2, Math.PI);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  return place(g, ...at);
}

function cog(r, teeth, thick, ...at) {
  const s = new THREE.Shape(), n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, q = i % 4 < 2 ? r : r * 0.8;
    if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, r * 0.32, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  return place(g, ...at);
}

// parts: [[geometry, '#colour'], ...] -> one geometry with vertex colours
function merge(parts) {
  const flat = parts.map(([g, c]) => [g.index ? g.toNonIndexed() : g, lin(c)]);
  const n = flat.reduce((s, [g]) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c] of flat) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) c.toArray(col, (o + i) * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

const TIN = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.34, envMapIntensity: 0.9 });
const MATTE = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.85, envMapIntensity: 0.3 });
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

function solid(parts, mat = TIN, shadow = true) {
  const m = new THREE.Mesh(merge(parts), mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---- wind-up karts -------------------------------------------------------

function face(r, y, z, gap, size, pupil = '#14161f') {
  const out = [];
  for (const s of [-1, 1]) {
    out.push([ball(size, 12, s * gap, y, z), '#ffffff']);
    out.push([ball(size * 0.58, 10, s * gap * 0.94, y, z + size * 0.62), pupil]);
  }
  return out;
}

const HEADS = {
  frog: c => [[ball(0.62, 18, 0, 0, 0, 0, 0, 0, 1.12, 0.82, 1), c.a], [ball(0.5, 14, 0, -0.2, 0.2, 0, 0, 0, 1.1, 0.5, 0.95), '#d9efa0'],
    [ball(0.24, 12, -0.34, 0.45, 0.12), c.a], [ball(0.24, 12, 0.34, 0.45, 0.12), c.a], ...face(0, 0.5, 0.24, 0.35, 0.17)],
  fox: c => [[ball(0.58, 18), c.a], [ball(0.34, 14, 0, -0.16, 0.42, 0, 0, 0, 0.9, 0.7, 1.2), '#fff3d6'], [ball(0.1, 10, 0, -0.1, 0.84), '#14161f'],
    [cyl(0, 0.24, 0.5, 4, -0.36, 0.6, 0, 0, 0, 0.25), c.a], [cyl(0, 0.24, 0.5, 4, 0.36, 0.6, 0, 0, 0, -0.25), c.a], ...face(0, 0.14, 0.46, 0.24, 0.13)],
  bear: c => [[ball(0.64, 18), c.a], [ball(0.3, 14, 0, -0.16, 0.5, 0, 0, 0, 1, 0.8, 0.9), '#e8c79a'], [ball(0.11, 10, 0, -0.04, 0.78), '#14161f'],
    [ball(0.22, 12, -0.46, 0.5, 0), c.a], [ball(0.22, 12, 0.46, 0.5, 0), c.a], [ball(0.13, 10, -0.46, 0.5, 0.13), '#e8c79a'], [ball(0.13, 10, 0.46, 0.5, 0.13), '#e8c79a'],
    ...face(0, 0.16, 0.54, 0.24, 0.12)],
  owl: c => [[ball(0.62, 18, 0, 0, 0, 0, 0, 0, 1.05, 1, 0.95), c.a], [cyl(0.32, 0.32, 0.1, 18, -0.26, 0.12, 0.46, Math.PI / 2), '#ffe7a8'], [cyl(0.32, 0.32, 0.1, 18, 0.26, 0.12, 0.46, Math.PI / 2), '#ffe7a8'],
    [cyl(0, 0.13, 0.3, 4, 0, -0.1, 0.66, 2.4), '#f5b21a'], [cyl(0, 0.17, 0.42, 4, -0.42, 0.6, 0, 0, 0, 0.4), c.a], [cyl(0, 0.17, 0.42, 4, 0.42, 0.6, 0, 0, 0, -0.4), c.a], ...face(0, 0.12, 0.46, 0.26, 0.17)],
  penguin: c => [[ball(0.6, 18), c.a], [ball(0.5, 16, 0, -0.08, 0.17), '#ffffff'], [cyl(0, 0.17, 0.44, 8, 0, -0.06, 0.78, Math.PI / 2), '#f5a11a'],
    [ball(0.2, 10, 0, 0.62, 0), '#e23d28'], [ring(0.45, 0.1, 20, 0, 0.38, 0, Math.PI / 2), '#e23d28'], ...face(0, 0.14, 0.56, 0.22, 0.12)],
  ladybird: c => [[ball(0.56, 18), '#1d2433'], [cyl(0.03, 0.03, 0.5, 6, -0.2, 0.66, 0, 0, 0, 0.3), '#1d2433'], [cyl(0.03, 0.03, 0.5, 6, 0.2, 0.66, 0, 0, 0, -0.3), '#1d2433'],
    [ball(0.11, 10, -0.28, 0.9, 0), c.a], [ball(0.11, 10, 0.28, 0.9, 0), c.a], ...face(0, 0.08, 0.42, 0.25, 0.2)],
  duck: c => [[ball(0.58, 18), c.a], [ball(0.3, 14, 0, -0.14, 0.62, 0, 0, 0, 1.15, 0.34, 0.95), '#f07a1c'], [cyl(0, 0.1, 0.4, 6, 0, 0.7, -0.1, -0.5), c.a],
    [cyl(0, 0.08, 0.3, 6, 0.1, 0.66, -0.16, -0.8, 0, -0.3), c.a], ...face(0, 0.18, 0.46, 0.23, 0.13)],
  rabbit: c => [[ball(0.56, 18), c.a], [ball(0.16, 12, -0.27, 0.86, -0.05, 0, 0, 0.16, 0.95, 3, 0.6), c.a], [ball(0.16, 12, 0.27, 0.86, -0.05, 0, 0, -0.16, 0.95, 3, 0.6), c.a],
    [ball(0.09, 10, -0.27, 0.86, 0.02, 0, 0, 0.16, 0.9, 3.6, 0.6), '#fff3d6'], [ball(0.09, 10, 0.27, 0.86, 0.02, 0, 0, -0.16, 0.9, 3.6, 0.6), '#fff3d6'],
    [ball(0.2, 12, 0, -0.16, 0.44, 0, 0, 0, 1.3, 0.8, 1), '#ffffff'], [ball(0.07, 8, 0, -0.06, 0.66), '#d8262f'], ...face(0, 0.12, 0.46, 0.23, 0.12)]
};

function wheelGeo(r, w) {
  return merge([[cyl(r, r, w, 18, 0, 0, 0, 0, 0, Math.PI / 2), '#23252f'], [cyl(r * 0.62, r * 0.62, w + 0.04, 14, 0, 0, 0, 0, 0, Math.PI / 2), '#fff3d6'],
    [cyl(r * 0.2, r * 0.2, w + 0.1, 8, 0, 0, 0, 0, 0, Math.PI / 2), '#d9a441'], [box(w + 0.07, r * 1.1, 0.07), '#d9a441']]);
}

function makeKart(racer) {
  const c = racer, g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const shell = [
    [slab(1.7, 3.1, 0.34, 0.4, 0, 0.36, 0), c.a],
    [slab(1.78, 3.18, 0.08, 0.42, 0, 0.32, 0), c.b],
    [ball(0.74, 18, 0, 0.72, 1.02, 0, 0, 0, 1, 0.52, 1.15), c.a],
    [ball(0.2, 10, 0, 1.02, 1.32, 0, 0, 0, 0.5, 0.6, 2.4), c.b],
    [slab(1.24, 0.7, 0.62, 0.24, 0, 0.72, -0.98), c.a],
    [slab(1.0, 0.34, 0.86, 0.14, 0, 0.72, -0.62), c.b],
    [cyl(0.09, 0.09, 1.9, 8, 0, 0.42, 1.05, 0, 0, Math.PI / 2), '#8b8f9c'],
    [cyl(0.09, 0.09, 2.0, 8, 0, 0.46, -1.05, 0, 0, Math.PI / 2), '#8b8f9c'],
    [cyl(0.17, 0.2, 0.14, 12, -0.45, 0.76, 1.62, Math.PI / 2), '#ffe7a8'],
    [cyl(0.17, 0.2, 0.14, 12, 0.45, 0.76, 1.62, Math.PI / 2), '#ffe7a8'],
    [ring(0.26, 0.05, 16, 0, 1.26, 0.52, -0.7), '#1d2433'],
    [cyl(0.04, 0.04, 0.5, 6, 0, 1.06, 0.7, 0.85), '#8b8f9c'],
    [ball(0.5, 14, 0, 1.22, -0.12, 0, 0, 0, 0.95, 1.1, 0.8), c.animal === 'ladybird' ? c.a : c.b],
    [ball(0.13, 8, -0.36, 1.2, 0.36), c.a], [ball(0.13, 8, 0.36, 1.2, 0.36), c.a],
    [cyl(0.09, 0.09, 0.5, 8, 0, 1.12, -1.55, Math.PI / 2), '#d9a441']
  ];
  body.add(solid(shell));
  const head = solid(HEADS[c.animal](c));
  head.position.set(0, 2.0, -0.08);
  body.add(head);
  const key = solid([[cyl(0.07, 0.07, 0.36, 8, 0, 0, 0, Math.PI / 2), '#f0c25a'], [ring(0.3, 0.1, 18, -0.34, 0, -0.18, 0, 0, 0), '#f0c25a'], [ring(0.3, 0.1, 18, 0.34, 0, -0.18), '#f0c25a']]);
  key.position.set(0, 1.12, -1.85);
  body.add(key);
  const wheels = [];
  const front = wheelGeo(0.4, 0.36), rear = wheelGeo(0.5, 0.46);
  for (const [x, z, big] of [[-0.98, 1.05, 0], [0.98, 1.05, 0], [-1.06, -1.05, 1], [1.06, -1.05, 1]]) {
    const pivot = new THREE.Group(), w = new THREE.Mesh(big ? rear : front, TIN);
    w.castShadow = true;
    pivot.position.set(x, big ? 0.5 : 0.4, z);
    pivot.add(w);
    body.add(pivot);
    wheels.push({ pivot, w, r: big ? 0.5 : 0.4, steer: !big });
  }
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.3, 24, 16), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false }));
  bubble.position.y = 1.1;
  bubble.visible = false;
  g.add(bubble);
  return { g, body, head, key, wheels, bubble };
}
