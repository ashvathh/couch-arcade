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

const TIN = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.55 });
const MATTE = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.85,  });
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

function solid(parts, mat = TIN, shadow = true) {
  const m = new THREE.Mesh(merge(parts), mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

