// Tennis players built from code. pose() is a pure function of a small snapshot,
// so the same data drives live play, replays and the title screen.
// Everything is worked out for a right-hander, then x is multiplied by `hand`.

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const v3 = (x, y, z) => new V3(x, y, z);
const UP = v3(0, 1, 0), DOWN = v3(0, -1, 0);

function limb(top, mid, bot, len, mat, seg = 12) {
  // A tapered limb with a rounded muscle in the middle, hanging down from its joint.
  const pts = [], n = 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n, r = t < 0.4 ? lerp(top, mid, Math.sin(t / 0.4 * Math.PI / 2)) : lerp(mid, bot, ease((t - 0.4) / 0.6));
    pts.push(new THREE.Vector2(r, -t * len));
  }
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, seg), mat);
  m.castShadow = true;
  return m;
}
const ballJoint = (r, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat); m.castShadow = true; return m; };

function stringTexture() {
  if (stringTexture.t) return stringTexture.t;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(250,250,235,.95)'; g.lineWidth = 2;
  for (let i = 4; i < 128; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  return stringTexture.t = new THREE.CanvasTexture(c);
}

function makeRacket(colour) {
  // Origin at the hand; the head points along +y. Sweet spot is 0.50 m up.
  const g = new THREE.Group(), frame = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.3, metalness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.8 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.016, 0.019, 0.2, 10), dark, 0, 0.02, 0);
  add(new THREE.TorusGeometry(0.128, 0.0105, 8, 36), frame, 0, 0.5, 0).scale.y = 1.28;
  for (const s of [-1, 1]) { const t = add(new THREE.CylinderGeometry(0.009, 0.009, 0.255, 8), frame, s * 0.036, 0.232, 0); t.rotation.z = -s * 0.24; }
  const st = new THREE.Mesh(new THREE.CircleGeometry(0.124, 28), new THREE.MeshBasicMaterial({ map: stringTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  st.position.set(0, 0.5, 0); st.scale.y = 1.28; g.add(st);
  return g;
}

function hairFor(cut, mat, band, trimMat) {
  const g = new THREE.Group();
  const cap = (r, phi, y = 0, tilt = -0.25) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14, 0, Math.PI * 2, 0, phi), mat); m.position.y = y; m.rotation.x = -tilt; m.castShadow = true; g.add(m); return m; };
  const blob = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  if (cut === 'cap') {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.117, 20, 12, 0, Math.PI * 2, 0, 1.45), trimMat); c.position.y = 0.022; c.castShadow = true; g.add(c);
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.011, 20, 1, false, Math.PI / 2, Math.PI), trimMat); peak.position.set(0, 0.034, -0.062); peak.scale.z = 1.25; peak.rotation.x = 0.12; peak.castShadow = true; g.add(peak);
    blob(0.1, 0, -0.022, 0.034, 1.04, 0.72, 0.85);
  } else {
    cap(0.114, 1.62, 0.012);
    if (cut === 'short') blob(0.07, 0, 0.082, -0.055, 1.3, 0.55, 0.8);
    if (cut === 'curly') for (let i = 0; i < 34; i++) { const a = i * 2.4, h = i / 34; const r = 0.104 * Math.sqrt(1 - h * h * 0.8); if (Math.cos(a) < -0.45 && h < 0.45) continue; blob(0.032, Math.sin(a) * r, 0.02 + h * 0.105, Math.cos(a) * r); }
    if (cut === 'bun') blob(0.05, 0, 0.082, 0.098);
    if (cut === 'bob') { for (const s of [-1, 1]) blob(0.055, s * 0.083, -0.045, 0.02, 0.62, 1.5, 1.1); blob(0.085, 0, -0.035, 0.058, 1.15, 1.15, 0.7); }
    if (cut === 'pony') { blob(0.035, 0, 0.05, 0.115); g.tail = blob(0.036, 0, -0.03, 0.142, 0.85, 2.5, 0.85); }
  }
  if (band) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.011, 8, 28), new THREE.MeshStandardMaterial({ color: band, roughness: 0.9 })); b.rotation.x = Math.PI / 2 - 0.14; b.position.y = 0.045; b.scale.z = 1.7; g.add(b); }
  return g;
}

function makePlayer(who, shade) {
  const S = who.size, M = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const skin = M(who.skin, 0.62), shirt = M(shade ? shade.shirt : who.shirt, 0.85), shorts = M(who.shorts, 0.85), trim = M(who.trim, 0.8), hair = M(who.hair, 0.9), white = M('#f7f7f4', 0.7), sole = M('#c9ccd2', 0.6);
  const root = new THREE.Group(), g = new THREE.Group();
  root.add(g);
  const add = (m, parent = g) => { parent.add(m); return m; };
  const f = who.skirt ? 1 : 0;     // slimmer frame

  // Torso: an oval lathe from waist to collar.
  const torso = add(new THREE.Group());
  const prof = f ? [[0.128, -0.02], [0.118, 0.07], [0.132, 0.17], [0.15, 0.27], [0.152, 0.35], [0.125, 0.42], [0.06, 0.465], [0.048, 0.48]]
    : [[0.148, -0.02], [0.142, 0.07], [0.158, 0.18], [0.178, 0.29], [0.18, 0.37], [0.145, 0.44], [0.068, 0.485], [0.055, 0.5]];
  const chest = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(p => new THREE.Vector2(...p))).getPoints(24), 24), shirt);
  chest.scale.set(1.1, 1, 0.72); chest.castShadow = true; add(chest, torso);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(f ? 0.055 : 0.062, 0.011, 8, 20), trim); collar.rotation.x = Math.PI / 2; collar.position.y = f ? 0.466 : 0.486; add(collar, torso);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.06), trim); st.position.set(s * (f ? 0.151 : 0.178), 0.2, 0); st.rotation.z = -s * 0.1; add(st, torso); }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 12), skin); neck.position.y = f ? 0.5 : 0.52; add(neck, torso);

  const head = add(new THREE.Group());
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.104, 24, 18), skin); skull.scale.set(0.92, 1.1, 1); skull.castShadow = true; add(skull, head);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.076, 18, 14), skin); jaw.position.set(0, -0.058, -0.022); jaw.scale.set(0.92, 0.9, 0.95); add(jaw, head);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), skin); nose.position.set(0, -0.016, -0.108); nose.scale.set(0.85, 1.3, 1); add(nose, head);
  const iris = M('#2b1a12', 0.3), brow = M(who.hair, 0.9), lip = M('#9c4a42', 0.7);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 12, 10), white); eye.position.set(s * 0.036, 0.012, -0.088); add(eye, head);
    const ir = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), iris); ir.position.set(s * 0.036, 0.011, -0.101); add(ir, head);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.01), brow); b.position.set(s * 0.037, 0.04, -0.097); b.rotation.z = -s * 0.12; add(b, head);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), skin); ear.position.set(s * 0.096, -0.004, 0.006); ear.scale.set(0.45, 1.15, 0.8); add(ear, head);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.008), lip); mouth.position.set(0, -0.056, -0.098); add(mouth, head);
  const hr = add(hairFor(who.cut, hair, who.band, trim), head);

  // Hips and kit
  const hips = add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), shorts)); hips.scale.set(f ? 1.0 : 1.06, 0.72, 0.8); hips.castShadow = true;
  const waist = add(new THREE.Mesh(new THREE.TorusGeometry(f ? 0.128 : 0.146, 0.014, 8, 24), trim));
  let skirt = null;
  if (f) { skirt = add(new THREE.Mesh(new THREE.LatheGeometry([[0.13, 0.03], [0.165, -0.07], [0.215, -0.19], [0.225, -0.215]].map(p => new THREE.Vector2(...p)), 20), new THREE.MeshStandardMaterial({ color: who.shorts, roughness: 0.85, side: THREE.DoubleSide }))); skirt.castShadow = true; }

  const parts = { arm: [], leg: [] };
  for (const s of [1, -1]) {
    const w = f ? 0.88 : 1;
    const up = add(limb(0.05 * w, 0.052 * w, 0.036 * w, 0.285, skin)), lo = add(limb(0.037 * w, 0.041 * w, 0.025 * w, 0.255, skin));
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * w, 0.067 * w, 0.15, 14, 1, true), new THREE.MeshStandardMaterial({ color: shirt.color, roughness: 0.85, side: THREE.DoubleSide })); sl.position.y = -0.06; sl.castShadow = true; up.add(sl);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.067 * w, 0.006, 6, 16), trim); hem.rotation.x = Math.PI / 2; hem.position.y = -0.133; up.add(hem);
    const sh = add(ballJoint(0.066 * w, shirt)), elb = add(ballJoint(0.037 * w, skin)), hand = add(ballJoint(0.037 * w, skin));
    hand.scale.set(0.85, 1.15, 1);
    if (s === 1) { const wb = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.032, 0.05, 12), who.band ? M(who.band, 0.95) : white); wb.position.y = -0.215; lo.add(wb); }
    parts.arm.push({ up, lo, sh, elb, hand });
    const th = add(limb(0.082 * w, 0.085 * w, 0.054 * w, 0.44, skin)), sn = add(limb(0.052 * w, 0.06 * w, 0.034 * w, 0.42, skin)), kn = add(ballJoint(0.054 * w, skin));
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.047 * w, 0.039 * w, 0.12, 12), white); sock.position.y = -0.365; sn.add(sock);
    if (!f) { const sht = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.116, 0.27, 16, 1, true), new THREE.MeshStandardMaterial({ color: who.shorts, roughness: 0.85, side: THREE.DoubleSide })); sht.position.y = -0.1; sht.castShadow = true; th.add(sht); }
    const foot = add(new THREE.Group());
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), white); shoe.scale.set(0.82, 0.72, 2.0); shoe.position.set(0, 0.045, -0.055); shoe.castShadow = true; foot.add(shoe);
    const sl2 = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.022, 0.255), sole); sl2.position.set(0, 0.012, -0.055); foot.add(sl2);
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.103, 0.022, 0.09), trim); flash.position.set(0, 0.048, -0.035); foot.add(flash);
    parts.leg.push({ th, sn, kn, foot });
  }
  const racket = add(makeRacket(shade ? shade.racket : who.trim === '#ffffff' ? '#e5313a' : who.trim));
  const spare = add(new THREE.Mesh(new THREE.SphereGeometry(RAD, 12, 10), BALLMAT())); spare.visible = false;
  g.scale.setScalar(S);
  return { root, g, torso, head, hair: hr, hips, waist, skirt, ...parts, racket, spare, who, f, tail: hr.tail };
}
const BALLMAT = () => BALLMAT.m || (BALLMAT.m = new THREE.MeshStandardMaterial({ color: '#d9f23a', roughness: 0.9, emissive: '#4a5a00', emissiveIntensity: 0.55 }));

// Stroke keyframes, right-handed, metres. h: hand, d: racket direction, yaw: shoulders, k: knee bend.
// rel is seconds before (-) or after (+) contact.
const K = (rel, h, d, yaw, k, o = {}) => ({ rel, h, d, yaw, k, off: null, lift: 0, lean: 0, ...o });
const READY = K(0, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' });
const STROKES = {
  driveF: [K(-0.95, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' }), K(-0.6, [0.42, 1.28, -0.02], [0.1, 0.95, 0.2], -0.95, 0.15, { off: [-0.05, 1.2, -0.42] }), K(-0.3, [0.56, 1.15, 0.34], [0.4, 0.5, 0.75], -1.25, 0.2, { off: [-0.3, 1.18, -0.46] }), K(-0.1, [0.58, 0.72, 0.2], [0.55, -0.35, 0.75], -0.75, 0.17, { off: [-0.42, 1.12, -0.25] }),
    K(0, [0.42, 0.92, -0.36], [0.95, 0.02, -0.2], -0.05, 0.1, { off: [-0.36, 1.1, -0.1] }), K(0.09, [0.16, 1.22, -0.6], [0.1, 0.6, -0.8], 0.45, 0.07, { off: [-0.32, 1.1, -0.05] }), K(0.24, [-0.34, 1.5, -0.24], [-0.55, 0.15, 0.8], 0.9, 0.08, { off: [-0.36, 1.32, -0.2] }), K(0.42, [-0.34, 1.42, -0.2], [-0.5, 0.0, 0.85], 0.75, 0.1, { off: [-0.34, 1.25, -0.24] }), K(0.8, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })],
  driveB: [K(-0.95, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'grip' }), K(-0.6, [-0.2, 1.12, -0.2], [-0.35, 0.92, 0.15], 0.95, 0.15, { off: 'grip' }), K(-0.3, [-0.36, 1.02, 0.2], [-0.45, 0.45, 0.78], 1.35, 0.2, { off: 'grip' }), K(-0.1, [-0.4, 0.72, 0.1], [-0.6, -0.3, 0.75], 1.0, 0.17, { off: 'grip' }),
    K(0, [-0.26, 0.92, -0.38], [-0.96, 0.02, -0.18], 0.35, 0.1, { off: 'grip' }), K(0.09, [-0.02, 1.2, -0.58], [-0.1, 0.6, -0.8], -0.2, 0.07, { off: 'grip' }), K(0.24, [0.36, 1.46, -0.22], [0.5, 0.2, 0.85], -0.75, 0.08, { off: 'grip' }), K(0.42, [0.36, 1.4, -0.2], [0.5, 0.1, 0.85], -0.6, 0.1, { off: 'grip' }), K(0.8, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })],
  sliceF: [K(-0.7, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], -0.3, 0.13, { off: 'throat' }), K(-0.3, [0.5, 1.5, 0.12], [0.3, 0.9, 0.3], -1.0, 0.16, { off: [-0.2, 1.2, -0.42] }), K(-0.1, [0.56, 1.32, 0.02], [0.6, 0.72, 0.2], -0.7, 0.18, { off: [-0.3, 1.15, -0.35] }), K(0, [0.44, 1.0, -0.36], [0.92, 0.25, -0.2], -0.2, 0.17), K(0.14, [0.2, 0.8, -0.66], [0.6, 0.2, -0.75], 0.2, 0.14), K(0.34, [0.02, 0.98, -0.62], [0.1, 0.5, -0.85], 0.3, 0.12), K(0.7, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })],
  sliceB: [K(-0.7, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0.4, 0.13, { off: 'throat' }), K(-0.3, [-0.3, 1.46, 0.08], [-0.2, 0.85, 0.5], 1.3, 0.16, { off: 'throat' }), K(-0.1, [-0.38, 1.25, 0.0], [-0.65, 0.65, 0.25], 1.1, 0.18, { off: [-0.32, 1.2, 0.2] }), K(0, [-0.26, 0.98, -0.4], [-0.94, 0.2, -0.16], 0.75, 0.17, { off: [-0.3, 1.1, 0.35] }), K(0.14, [0.14, 0.8, -0.7], [-0.5, 0.2, -0.8], 0.45, 0.14, { off: [-0.38, 1.05, 0.38] }), K(0.34, [0.42, 1.05, -0.56], [0.2, 0.5, -0.8], 0.25, 0.12, { off: [-0.4, 1.05, 0.25] }), K(0.7, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })],
  volleyF: [K(-0.6, [0.16, 1.1, -0.4], [-0.35, 0.8, -0.45], 0, 0.17, { off: 'throat' }), K(-0.2, [0.46, 1.28, -0.12], [0.45, 0.85, 0.05], -0.55, 0.18), K(0, [0.44, 1.1, -0.42], [0.8, 0.55, -0.2], -0.25, 0.17), K(0.14, [0.34, 1.0, -0.62], [0.6, 0.6, -0.5], -0.05, 0.15), K(0.5, [0.16, 1.1, -0.4], [-0.35, 0.8, -0.45], 0, 0.17, { off: 'throat' })],
  volleyB: [K(-0.6, [0.16, 1.1, -0.4], [-0.35, 0.8, -0.45], 0, 0.17, { off: 'throat' }), K(-0.2, [-0.26, 1.25, -0.16], [-0.45, 0.85, 0.1], 0.8, 0.18, { off: 'throat' }), K(0, [-0.24, 1.08, -0.44], [-0.8, 0.55, -0.15], 0.6, 0.17, { off: [-0.34, 1.1, 0.1] }), K(0.14, [-0.06, 0.98, -0.62], [-0.6, 0.6, -0.5], 0.4, 0.15, { off: [-0.4, 1.05, 0.2] }), K(0.5, [0.16, 1.1, -0.4], [-0.35, 0.8, -0.45], 0, 0.17, { off: 'throat' })],
  smash: [K(-0.8, [0.16, 1.05, -0.36], [-0.3, 0.8, -0.45], -0.3, 0.13, { off: 'throat' }), K(-0.35, [0.44, 1.72, 0.18], [-0.1, 0.95, 0.25], -1.05, 0.16, { off: [-0.12, 1.98, -0.35] }), K(-0.1, [0.34, 1.7, 0.2], [0.15, -0.9, 0.35], -0.6, 0.08, { off: [-0.2, 1.5, -0.35], lift: 0.05 }), K(0, [0.2, 2.02, -0.28], [0.08, 0.98, -0.18], -0.05, 0.02, { off: [-0.12, 1.1, -0.25], lift: 0.1 }), K(0.1, [-0.02, 1.5, -0.68], [-0.1, -0.3, -0.92], 0.35, 0.06, { off: [-0.1, 1.05, -0.2], lift: 0.03 }), K(0.28, [-0.36, 0.86, -0.32], [-0.4, -0.6, 0.6], 0.6, 0.14), K(0.7, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })],
  serve: [K(-1.3, [0.12, 1.06, -0.42], [0.05, 0.3, -0.95], -0.75, 0.05, { off: [-0.04, 1.04, -0.48] }), K(-1.12, [0.2, 0.86, -0.22], [0.25, -0.4, -0.8], -0.85, 0.08, { off: [-0.08, 0.98, -0.44] }), K(-0.92, [0.5, 0.95, 0.2], [0.5, -0.1, 0.8], -1.0, 0.1, { off: [-0.12, 1.82, -0.42] }), K(-0.55, [0.5, 1.5, 0.26], [0.1, 0.85, 0.4], -1.2, 0.2, { off: [-0.12, 1.98, -0.36], lean: 0.14 }), K(-0.26, [0.44, 1.66, 0.26], [-0.2, 0.95, 0.1], -1.15, 0.26, { off: [-0.12, 1.95, -0.34], lean: 0.18 }),
    K(-0.1, [0.34, 1.7, 0.24], [0.15, -0.92, 0.32], -0.6, 0.04, { off: [-0.2, 1.5, -0.32], lift: 0.12, lean: 0.06 }), K(0, [0.2, 2.02, -0.26], [0.1, 0.98, -0.16], 0.0, 0.0, { off: [-0.1, 1.15, -0.25], lift: 0.2, lean: -0.1 }), K(0.1, [-0.04, 1.5, -0.7], [-0.1, -0.35, -0.92], 0.4, 0.05, { off: [-0.08, 1.05, -0.2], lift: 0.12, lean: -0.3 }), K(0.28, [-0.4, 0.82, -0.36], [-0.45, -0.6, 0.55], 0.7, 0.18, { off: [-0.2, 1.05, -0.22], lean: -0.3 }), K(0.8, [0.16, 1.02, -0.36], [-0.45, 0.72, -0.5], 0, 0.13, { off: 'throat' })]
};

const throatAt = 0.3, gripAt = 0.09, SWEET = 0.5;
function frame(keys, rel) {
  if (rel <= keys[0].rel) return { a: keys[0], b: keys[0], u: 0 };
  for (let i = 1; i < keys.length; i++) if (rel < keys[i].rel) return { a: keys[i - 1], b: keys[i], u: (rel - keys[i - 1].rel) / (keys[i].rel - keys[i - 1].rel), i };
  return null;
}
const spline = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);

function between(keys, rel) {
  const f = frame(keys, rel);
  if (!f) return null;
  if (!f.i) return { ...f.a, h: [...f.a.h], d: [...f.a.d] };
  const i = f.i, p0 = keys[Math.max(0, i - 2)], p1 = keys[i - 1], p2 = keys[i], p3 = keys[Math.min(keys.length - 1, i + 1)], u = f.u, s = ease(u);
  const cr = k => p1[k].map((_, j) => spline(p0[k][j], p1[k][j], p2[k][j], p3[k][j], u));
  return { h: cr('h'), d: cr('d'), yaw: lerp(p1.yaw, p2.yaw, s), k: lerp(p1.k, p2.k, s), lift: lerp(p1.lift, p2.lift, s), lean: lerp(p1.lean, p2.lean, s), offA: p1.off, offB: p2.off, offU: s };
}

function setBone(m, a, b, len) {
  const d = b.clone().sub(a), L = d.length() || 1e-4;
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(DOWN, d.divideScalar(L));
  m.scale.y = L / len;
}
// Two-bone reach from a to b, bending towards `pole`.
function reach(a, b, l1, l2, pole) {
  const d = b.clone().sub(a);
  let L = d.length();
  const max = (l1 + l2) * 0.998;
  if (L > max) { d.multiplyScalar(max / L); L = max; b = a.clone().add(d); }
  const n = d.clone().divideScalar(L || 1), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1);
  const p = pole.clone().addScaledVector(n, -pole.dot(n));
  if (p.lengthSq() < 1e-6) p.set(0, 0, 1);
  p.normalize();
  return { mid: a.clone().addScaledVector(n, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), end: b };
}

// s: { x, z, side, hand, vx, vz, ph, t, mood, an: {kind, fore, tc, t0, cx, cy, cz, wait}, ball }
function pose(M, s) {
  const h = s.hand, S = M.who.size, face = s.side === 0 ? 1 : -1;
  M.root.position.set(s.x, 0, s.z);
  M.root.rotation.y = s.side === 0 ? 0 : Math.PI;
  // Velocity in the player's own frame (x right, z back), still un-mirrored.
  const vx = s.vx * face, vz = s.vz * face, sp = Math.hypot(vx, vz), run = clamp(sp / 5.2, 0, 1);

  // --- upper body keyframe
  let k = null, rel = 9, a = s.an, W = 0, contact = null;
  if (a) {
    rel = s.t - a.tc;
    if (a.wait) rel = Math.min(rel, -0.26);
    const name = a.kind === 'serve' || a.kind === 'smash' ? a.kind : a.kind + (a.fore ? 'F' : 'B');
    k = between(STROKES[name], rel);
    if (k && a.cx !== undefined && a.kind !== 'serve' || (k && a.kind === 'serve' && a.cx !== undefined)) {
      // Bend the stroke so the strings meet the real ball.
      W = rel < 0 ? ease(1 + rel / 0.16) : ease(1 - rel / 0.12);
      contact = v3((a.cx - s.x) * face, a.cy, (a.cz - s.z) * face).divideScalar(S);
      contact.x *= h;
    }
  }
  if (!k) k = { ...READY, h: [...READY.h], d: [...READY.d], offA: 'throat', offB: 'throat', offU: 0 };
  const idle = !a || rel > 0.7;
  const sway = idle && sp < 0.6 ? Math.sin(s.t * 5.2) * 0.012 : 0;
  let hand = v3(...k.h), dir = v3(...k.d).normalize();
  if (s.mood > 0 && idle) { const p = Math.sin(clamp((s.t - s.mt - 0.25) / 0.9, 0, 1) * Math.PI); hand.lerp(v3(0.34, 1.75, -0.2), p); dir.lerp(v3(0.1, 0.95, -0.15), p).normalize(); k.offA = k.offB = [-0.26, 1.0 + p * 0.4, -0.3]; k.offU = 0; }
  if (s.mood < 0 && idle) { const p = ease((s.t - s.mt - 0.2) / 0.5); hand.lerp(v3(0.3, 0.76, -0.1), p); dir.lerp(v3(0.15, -0.75, -0.55), p).normalize(); k.offA = k.offB = [-0.28, 0.8, -0.04]; k.offU = 0; }

  let shift = 0, dip = 0;
  if (contact && W > 0) {
    const want = contact.clone().addScaledVector(dir, -SWEET), nominal = v3(...k.h);
    // Lunge and lean towards wide or low balls.
    const ext = want.x - (a.fore || a.kind === 'smash' || a.kind === 'serve' ? 0.5 : -0.34);
    shift = clamp(ext, -0.55, 0.55) * (Math.abs(ext) > 0.05 ? 0.85 : 0) * W;
    dip = clamp(0.85 - contact.y, 0, 0.6) * 0.45 * W;
    hand = nominal.lerp(want, W);
  }

  const bob = sp > 0.8 ? Math.abs(Math.sin(s.ph)) * 0.045 * run : 0;
  const crouch = k.k + run * 0.05 + dip + (idle && sp < 0.6 && s.mood === 0 ? 0.02 : 0);
  const air = k.lift || 0;
  const pel = v3(shift * 0.75, 0.93 - crouch + bob + air + sway, run * -0.02);
  const yaw = k.yaw, hipYaw = yaw * 0.45, leanF = -(0.10 + run * 0.16 * clamp(-vz / (sp + 0.01), -0.4, 1) + crouch * 0.6) + (k.lean || 0), leanS = clamp(-shift * 0.75 - vx * h / 5.2 * 0.10, -0.5, 0.5);
  const qT = new Q4().setFromEuler(new THREE.Euler(leanF, 0, leanS, 'XYZ')).multiply(new Q4().setFromAxisAngle(UP, yaw));

  const mir = p => { p.x *= h; return p; }, mq = q => { if (h < 0) { q.y *= -1; q.z *= -1; } return q; };
  const shW = M.f ? 0.168 : 0.196, neckY = M.f ? 0.405 : 0.42;
  const place = (x, y, z) => v3(x, y, z).applyQuaternion(qT).add(pel);
  const base = place(0, 0.05, 0), rs = place(shW, neckY, 0), ls = place(-shW, neckY, 0);

  // --- racket arm, then the other hand
  const armR = reach(rs, hand, 0.285, 0.265, v3(0.5, -0.75, 0.45));
  hand = armR.end;
  const offPoint = o => o === 'throat' ? hand.clone().addScaledVector(dir, throatAt) : o === 'grip' ? hand.clone().addScaledVector(dir, gripAt) : o ? v3(...o) : v3(-0.34, 1.02, -0.28);
  let lh = offPoint(k.offA).lerp(offPoint(k.offB), k.offU || 0);
  if (run > 0.35 && !a) lh.lerp(v3(-0.3, 1.1 + Math.sin(s.ph) * 0.1, -0.25 + Math.sin(s.ph) * 0.24), 0.8 * run);
  const armL = reach(ls, lh, 0.285, 0.265, v3(-0.5, -0.8, 0.35));
  for (const [i, A, sh] of [[0, armR, rs], [1, armL, ls]]) {
    const m = M.arm[i], e = mir(A.end.clone()), c = mir(A.mid.clone()), o = mir(sh.clone());
    setBone(m.up, o, c, 0.285); setBone(m.lo, c, e, 0.255);
    m.sh.position.copy(o); m.elb.position.copy(c); m.hand.position.copy(e);
  }
  const rk = M.racket;
  rk.position.copy(mir(hand.clone()));
  // The racket face looks along the swing: roughly at the net through contact.
  const D = mir(dir.clone()), nrm = v3(0, a && Math.abs(rel) < 0.12 ? 0.05 : 0.25, -1);
  const zAx = nrm.addScaledVector(D, -nrm.dot(D)).normalize(), xAx = D.clone().cross(zAx).normalize();
  rk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, D, zAx));

  // --- torso, head, hips
  M.torso.position.copy(mir(base.clone())); M.torso.quaternion.copy(mq(qT.clone()));
  M.head.position.copy(mir(place(0, M.f ? 0.665 : 0.69, -0.015)));
  let hy = yaw * 0.12, hp = -0.02;
  if (s.ball) {
    const to = v3((s.ball.x - s.x) * face * h, s.ball.y - 1.55 * S, (s.ball.z - s.z) * face);
    if (to.z < 1.5 || Math.abs(to.x) > 0.5) { hy = clamp(Math.atan2(-to.x, -to.z), -1.25, 1.25); hp = clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.7, 1.05); }
  }
  if (s.mood < 0) hp = -0.35;
  M.head.quaternion.copy(mq(new Q4().setFromEuler(new THREE.Euler(hp, hy, leanS * 0.4, 'YXZ'))));
  const hq = mq(new Q4().setFromEuler(new THREE.Euler(leanF * 0.4, hipYaw, leanS * 0.4)));
  const hpv = mir(pel.clone());
  M.hips.position.copy(hpv); M.hips.quaternion.copy(hq);
  M.waist.position.copy(hpv).add(v3(0, 0.05, 0)); M.waist.quaternion.copy(hq).multiply(new Q4().setFromAxisAngle(v3(1, 0, 0), Math.PI / 2)); M.waist.scale.set(1.08, 0.75, 1);
  if (M.skirt) { M.skirt.position.copy(hpv); M.skirt.quaternion.copy(hq); M.skirt.scale.set(1 + run * 0.08, 1, 0.88 + run * 0.12); }
  if (M.tail) { M.tail.rotation.x = 0.2 + run * 0.5 + Math.sin(s.ph * 2) * 0.12 * run; M.tail.rotation.z = Math.sin(s.ph) * 0.3 * run - vx * 0.03; }

  // --- legs
  const stance = 0.17 + crouch * 0.55, mx = vx * h;
  // Open or closed stance as the shoulders turn.
  const turn = clamp(yaw, -1.2, 1.2) * 0.22;
  for (let i = 0; i < 2; i++) {
    const sd = i === 0 ? 1 : -1;
    const hip = v3(sd * 0.088, -0.03, 0).applyAxisAngle(UP, hipYaw).add(pel);
    let fx = sd * stance * (1 + Math.abs(shift) * 0.7) + shift * 0.55, fz = -sd * turn, fy = 0;
    if (sp > 0.5) {
      const c = s.ph + (sd > 0 ? 0 : Math.PI), str = Math.min(0.46, 0.10 + sp * 0.075), sw = Math.sin(c), up = Math.max(0, Math.cos(c));
      const w = clamp((sp - 0.5) / 1.2, 0, 1);
      fx = lerp(fx, sd * lerp(0.13, 0.085, run) + mx / sp * sw * str, w);
      fz = lerp(fz, vz / sp * sw * str, w);
      fy = up * (0.05 + run * 0.2) * w;
    } else if (idle && s.mood === 0) fy = Math.max(0, Math.sin(s.t * 5.2 + (sd > 0 ? 0 : Math.PI))) * 0.012;
    if (a && (a.kind === 'serve' || a.kind === 'smash')) {
      // Sideways stance, driving up and forward off both feet, landing on the front one.
      const land = ease(rel / 0.25);
      fx = lerp(sd > 0 ? 0.10 : -0.06, sd * 0.16, land);
      fz = lerp(sd > 0 ? 0.24 : -0.16, sd > 0 ? (rel > 0.1 ? 0.35 : 0.24) : -0.32, land);
      if (rel > 0.35) { const b = ease((rel - 0.35) / 0.35); fz = lerp(fz, 0, b); fx = lerp(fx, sd * stance, b); }
      fy = air * 0.95 + (sd > 0 && rel > 0 && rel < 0.45 ? Math.sin(rel / 0.45 * Math.PI) * 0.3 : 0);
    }
    const ank = v3(fx, 0.085 + fy, fz + 0.02), L = reach(hip, ank, 0.44, 0.42, v3(sd * 0.22, 0, -1)), m = M.leg[i];
    const H = mir(hip.clone()), N = mir(L.mid.clone()), F = mir(L.end.clone());
    setBone(m.th, H, N, 0.44); setBone(m.sn, N, F, 0.42);
    m.kn.position.copy(N);
    m.foot.position.copy(F).add(v3(0, -0.085, 0));
    const fyaw = (hipYaw * 0.5 - sd * 0.18) * h + (sp > 1.5 ? clamp(-Math.atan2(mx * h, Math.max(1.5, -vz + 2)), -1.1, 1.1) * run : 0);
    m.foot.rotation.set(fy > 0.03 ? -Math.min(0.7, fy * 2.6) : 0, fyaw, 0, 'YXZ');
  }
  // The ball in the tossing hand
  M.spare.visible = !!s.held;
  if (s.held) M.spare.position.copy(mir(armL.end.clone())).add(v3(0, 0.05, -0.02));
}
