// Bows, arrows, archers and everything an arrow can hit.
import { E, THREE, v, clamp, lerp, damp, rnd, mat, mesh, boxG, cyl, sph, Trail, surf, textTex } from './core.js';
import { Human, Moves } from './human.js';
import { Snd } from './audio.js';
const V = THREE.Vector3, PI = Math.PI;

// ---------------------------------------------------------------- how an archer stands (left shoulder to the target; mirrored for a left-hander)
Object.assign(Moves, {
  archer: { loop: 1, len: 1, keys: [[0, { y: .985, hip: [-.10, 0, 0], chest: [-.06, 0, .02], LA: [1, .04, .02], LF: [1, .04, .05], RA: [-.92, .22, .20], RF: [.95, .22, .12], LU: [.21, -1, .02], LL: [.05, -1, -.04], RU: [-.21, -1, .02], RL: [-.05, -1, -.04], face: [1, 0, .05] }]] },
  archerRest: { loop: 1, len: 1, keys: [[0, { y: .985, hip: [.35, 0, 0], chest: [.45, .03, 0], LA: [.55, -.75, .40], LF: [.55, -.35, .75], RA: [-.35, -.95, .15], RF: [.15, -.65, .75], LU: [.17, -1, .04], LL: [.04, -1, -.04], RU: [-.17, -1, .02], RL: [-.04, -1, -.05], face: [.7, .02, .7] }]] },
});

// ---------------------------------------------------------------- the bow: limbs really bend, so they are rebuilt as it is drawn
const RIB = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
class Limb {
  constructor(m, s, k) {
    this.s = s; this.k = k; this.n = 14; const n = this.n, g = this.g = new THREE.BufferGeometry(), ix = []; this.p = new Float32Array((n + 1) * 24); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < n; i++) for (let f = 0; f < 4; f++) { const a = i * 8 + f * 2, b = a + 1, c = a + 8, d = c + 1; ix.push(a, c, b, b, c, d); } g.setIndex(ix); this.mesh = mesh(g, m); this.mesh.frustumCulled = false; this.tip = v(); this.set(0);
  }
  // y and z along the limb, u from the handle to the tip
  at(u, pull) { const { h0, h1, z0, z1, re } = this.k; return [lerp(h0, h1, u) - .115 * pull * u * u, lerp(z0, z1, u * (2 - u) * .55 + u * .45) + re * u ** 5 - .205 * pull * u * u * (1 + .15 * u)]; }
  set(pull) {
    const n = this.n, P = this.p; for (let i = 0; i <= n; i++) {
      const u = i / n, [y, z] = this.at(u, pull), [y1, z1] = this.at(Math.min(1, u + .02), pull), [y0, z0] = this.at(Math.max(0, u - .02), pull); let ty = y1 - y0, tz = z1 - z0; const l = Math.hypot(ty, tz); ty /= l; tz /= l;
      const w = lerp(.020, .0085, u ** 1.4) * this.k.w, th = lerp(.0085, .0042, u) * this.k.t; const c = RIB.map(([a, b]) => [a * w, y - tz * b * th, z + ty * b * th]);
      for (let f = 0; f < 4; f++) for (let e = 0; e < 2; e++) { const q = c[(f + e) % 4], k = (i * 8 + f * 2 + e) * 3; P[k] = q[0]; P[k + 1] = q[1] * this.s; P[k + 2] = q[2]; } if (i === n) this.tip.set(0, y * this.s, z);
    }
    if (this.s < 0 && !this.fl) { this.fl = 1; const I = this.g.index.array; for (let i = 0; i < I.length; i += 3) { const a = I[i]; I[i] = I[i + 1]; I[i + 1] = a; } } this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals();
  }
}
const STYLE = {
  recurve: { h0: .24, h1: .83, z0: .035, z1: -.17, re: .085, w: 1, t: 1, brace: .20 },
  long: { h0: .05, h1: .92, z0: .01, z1: -.15, re: 0, w: .74, t: 1.7, brace: .17 },
};
export const PULL = .46; // how far the string travels, in metres
export class Bow {
  constructor(o = {}) {
    const k = this.k = STYLE[o.style] || STYLE.recurve, g = this.g = new THREE.Group(), wood = o.style === 'long'; const paint = mat(o.color || '#c4242b', .32, .35), dark = mat('#17181c', .5, .3), lm = wood ? surf({ key: 'yew', roughness: .5, uniforms: { uA: { value: new THREE.Color(o.color || '#8a5530') } }, color: 'c=uA*(.72+.5*n2(vec2(vO.y*70.,vO.x*900.)))*(.9+.2*n2(vec2(vO.y*8.,2.)));' }) : mat(o.limb || '#20232b', .28, .25);
    this.L = [new Limb(lm, 1, k), new Limb(lm, -1, k)]; g.add(this.L[0].mesh, this.L[1].mesh);
    if (wood) { const grip = mesh(cyl(.0175, .0175, .115, 14), surf({ key: 'wrap', roughness: .9, base: '#3a2417', color: 'c*=.7+.5*step(.5,fract(vO.y*110.));' }), 0, 0, 0); g.add(grip); for (const s of [1, -1]) g.add(mesh(cyl(.0155, .0185, .05, 12), lm, 0, s * .075, .004)); }
    else {
      // a machined riser: a curved spine with a sight window, a grip, limb pockets, a sight and a stabiliser
      const sh = new THREE.Shape(); sh.moveTo(.052, .262); sh.lineTo(.018, .266); sh.quadraticCurveTo(.004, .17, .018, .09); sh.quadraticCurveTo(.002, .055, -.020, .040); sh.quadraticCurveTo(-.012, -.02, .004, -.075); sh.quadraticCurveTo(.020, -.14, .012, -.266); sh.lineTo(.050, -.262); sh.quadraticCurveTo(.056, -.15, .046, -.07); sh.quadraticCurveTo(.030, 0, .042, .05); sh.quadraticCurveTo(.050, .17, .052, .262);
      for (const [y, r] of [[.205, .0075], [.165, .009], [-.13, .009], [-.185, .0085], [-.232, .006]]) { const h = new THREE.Path(); h.absellipse(.032 - (y < -.1 ? .001 : .001), y, r * .8, r * 1.5, 0, PI * 2); sh.holes.push(h); }
      const rg = new THREE.ExtrudeGeometry(sh, { depth: .017, bevelEnabled: true, bevelSize: .0035, bevelThickness: .0035, bevelSegments: 2, curveSegments: 10 }); rg.translate(0, 0, -.0085); rg.rotateY(-PI / 2); g.add(mesh(rg, paint)); const gp = mesh(new THREE.CapsuleGeometry(.0155, .062, 6, 14), dark, 0, -.004, .012); gp.scale.set(.95, 1, 1.25); gp.rotation.x = .16; g.add(gp);
      for (const s of [1, -1]) { g.add(mesh(boxG(.040, .034, .022), dark, 0, s * .252, .036)); const b = mesh(cyl(.0065, .0065, .012, 12), mat('#c9ccd2', .25, .9), 0, s * .252, .052); b.rotation.x = PI / 2; g.add(b); }
      const rod = mesh(cyl(.0062, .0062, .56, 10), dark, 0, -.10, .32); rod.rotation.x = PI / 2; g.add(rod); const wt = mesh(cyl(.0125, .0125, .05, 14), mat('#c9ccd2', .25, .9), 0, -.10, .62); wt.rotation.x = PI / 2; g.add(wt);
      const side = o.left ? 1 : -1; const bar = mesh(boxG(.05, .006, .006), dark, side * -.028, .095, .055); g.add(bar); this.ring = mesh(new THREE.TorusGeometry(.0085, .0012, 8, 22), mat('#ffcf33', .4, .2, { emissive: '#8a6500' }), side * -.058, .095, .055, { cast: false }); g.add(this.ring); g.add(mesh(sph(.0013, 8, 6), mat('#ff3b2f', .4, 0, { emissive: '#ff2a1a', emissiveIntensity: 1.2 }), side * -.058, .095, .055, { cast: false }));
    }
    const sm = mat(wood ? '#e9dfc6' : o.string || '#f4f1e8', .8); this.st = [0, 1].map(() => { const c = mesh(cyl(.0015, .0015, 1, 6), sm); c.frustumCulled = false; g.add(c); return c; }); this.nock = v(0, 0, -k.brace); this.wob = 0; this.p = 0; this.set(0); if (o.scale) g.scale.setScalar(o.scale);
  }
  set(pull) {
    const p = this.p = pull; for (const l of this.L) l.set(p); this.nock.set(0, .012, -this.k.brace - PULL * p + Math.sin(this.wob * 90) * .014 * this.wob); const a = v();
    this.L.forEach((l, i) => { const c = this.st[i], L = a.copy(l.tip).sub(this.nock).length(); c.scale.set(1, L, 1); c.position.copy(l.tip).add(this.nock).multiplyScalar(.5); c.quaternion.setFromUnitVectors(UP, a.normalize()); });
  }
  twang() { this.wob = 1; }
  update(dt, pull) { this.wob = Math.max(0, this.wob - dt * 2.6); if (Math.abs(pull - this.p) > .002 || this.wob > 0) this.set(pull); }
}
const UP = v(0, 1, 0), FWD = v(0, 0, 1);

// ---------------------------------------------------------------- arrows (point along +z, nock at the origin)
const AG = {}; export const ALEN = .72;
export function arrow(color = '#e8432e', o = {}) {
  const g = new THREE.Group(); AG.s ||= cyl(.0034, .0034, ALEN, 8).rotateX(PI / 2).translate(0, 0, ALEN / 2); AG.p ||= new THREE.ConeGeometry(.0048, .045, 8).rotateX(PI / 2).translate(0, 0, ALEN + .02); AG.n ||= cyl(.0042, .0036, .02, 8).rotateX(PI / 2).translate(0, 0, .006);
  AG.f ||= (() => { const s = new THREE.Shape(); s.moveTo(0, .03); s.lineTo(.013, .036); s.quadraticCurveTo(.015, .075, 0, .115); const q = new THREE.ShapeGeometry(s, 6), P = []; q.toNonIndexed().attributes.position.array.forEach(x => P.push(x)); const out = []; for (let i = 0; i < 3; i++) { const a = PI / 2 + i * PI * 2 / 3; for (let j = 0; j < P.length; j += 3) { const r = P[j] + .003; out.push(Math.cos(a) * r, Math.sin(a) * r, P[j + 1]); } } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); b.computeVertexNormals(); return b; })();
  arrow.m ||= { shaft: mat('#23262e', .4, .1), wood: mat('#c79a62', .7), tip: mat('#cfd3d8', .25, .9) }; const F = arrow.fm ||= {}, fm = F[color] ||= mat(color, .7, 0, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: .18 });
  g.add(mesh(AG.s, o.wood ? arrow.m.wood : arrow.m.shaft), mesh(AG.p, arrow.m.tip), mesh(AG.n, fm), mesh(AG.f, fm)); if (o.k) g.scale.setScalar(o.k); g.children.forEach(m => { m.receiveShadow = false; }); return g;
}

// ---------------------------------------------------------------- target faces
export const RING = [[10, '#f4f3ee', '#1a1a1a'], [9, '#f4f3ee', '#1a1a1a'], [8, '#17181b', '#fff'], [7, '#17181b', '#fff'], [6, '#2f9fd8', '#1a1a1a'], [5, '#2f9fd8', '#1a1a1a'], [4, '#e2362b', '#1a1a1a'], [3, '#e2362b', '#1a1a1a'], [2, '#ffd21f', '#1a1a1a'], [1, '#ffd21f', '#1a1a1a']];
const FT = {};
export function faceTex(kind = 'full') {
  if (FT[kind]) return FT[kind]; const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#efe9da'; g.fillRect(0, 0, S, S); const R = S * .488; const disc = (r, f, s = 'rgba(20,20,20,.75)', w = 2) => { g.beginPath(); g.arc(S / 2, S / 2, r, 0, 7); g.fillStyle = f; g.fill(); if (s) { g.lineWidth = w; g.strokeStyle = s; g.stroke(); } };
  if (kind === 'full') { RING.forEach(([k, f, t]) => { disc(R * k / 10, f, /17181b/.test(f) ? 'rgba(255,255,255,.75)' : 'rgba(20,20,20,.8)'); }); g.beginPath(); g.arc(S / 2, S / 2, R * .05, 0, 7); g.strokeStyle = '#222'; g.lineWidth = 2; g.stroke(); g.font = '700 26px "Sofia Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; RING.forEach(([k, , t], i) => { if (i > 8) return; g.fillStyle = t; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.fillText(String(11 - k), S / 2 + dx * R * (k - .5) / 10, S / 2 + dy * R * (k - .5) / 10); }); }
  else if (kind === 'bull') { [['#e2362b', 1], ['#f6f2e6', .78], ['#e2362b', .56], ['#f6f2e6', .34], ['#ffd21f', .18]].forEach(([f, k]) => disc(R * k, f, null)); }
  else if (kind === 'wood') { [['#f6f2e6', 1], ['#1f5fa8', .74], ['#f6f2e6', .48], ['#e2362b', .24]].forEach(([f, k]) => disc(R * k, f, null)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return FT[kind] = t;
}
const strawM = () => strawM.m ||= surf({ key: 'straw', roughness: .95, uniforms: { uA: { value: new THREE.Color('#d2ab62') } }, color: 'float r=length(vO.xy)*46.; float a=atan(vO.x,vO.y); c=uA*(.66+.34*smoothstep(.1,.5,abs(fract(r)-.5)*1.6))*(.82+.35*n2(vec2(a*60.,r*3.+vO.z*90.)));', bump: 'h=abs(fract(length(vO.xy)*46.)-.5)*.010;' });
const woodM = () => woodM.m ||= surf({ key: 'post', roughness: .82, uniforms: { uA: { value: new THREE.Color('#9a6d42') } }, color: 'c=uA*(.7+.5*fbm(vec2(vO.x*30.+vO.z*30.,vO.y*3.)));' });
export { strawM, woodM };
// A round straw boss on an easel. r: radius of the printed face
export function butt(r = .61, o = {}) {
  const g = new THREE.Group(), R = r * 1.07, y = o.y ?? 1.3; const top = new THREE.Group(); top.position.y = y; top.rotation.x = -(o.tilt ?? .17); g.add(top); const b = mesh(cyl(R, R, .16, 56).rotateX(PI / 2), strawM(), 0, 0, -.081); top.add(b); const f = mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshStandardMaterial({ map: faceTex(o.face || 'full'), roughness: .82 }), 0, 0, .004, { cast: false }); top.add(f); for (const a of [PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4]) top.add(mesh(cyl(.006, .006, .02, 8).rotateX(PI / 2), mat('#e9e4d4', .5), Math.cos(a) * r * .97, Math.sin(a) * r * .97, .01, { cast: false }));
  if (o.stand !== false) { const leg = (x0, y0, z0, x1, y1, z1) => { const a = v(x0, y0, z0), c = v(x1, y1, z1), L = a.distanceTo(c), m = mesh(boxG(.05, L, .035), woodM()); m.position.copy(a).add(c).multiplyScalar(.5); m.quaternion.setFromUnitVectors(UP, c.sub(a).normalize()); g.add(m); }; const w = R * .72; leg(-w, 0, .12, -w * .22, y + R * 1.12, -.26); leg(w, 0, .12, w * .22, y + R * 1.12, -.26); leg(0, 0, -1.05, 0, y + R * 1.05, -.28); leg(-w * .92, y - R * 1.02, -.02, w * .92, y - R * 1.02, -.02); }
  g.userData = { top, face: f }; return g;
}
export const ringOf = (d, r) => { const k = d / r * 10; return k > 10.05 ? 0 : k < .5 ? 11 : Math.max(1, 10 - Math.floor(Math.max(0, k - .02))); }; // 11 stands for the X

// ---------------------------------------------------------------- things to hit. Every mark works in its own frame, so it can move, swing or spin.
const inv = new THREE.Matrix4(), A = v(), B = v(), T1 = v();
export class Mark {
  // kind: 'disc' (faces +z, radius r), 'plate' (faces +z, half sizes w,h or a test), 'ball' (radius r), 'box' (half sizes w,h,d)
  constructor(obj, kind, o = {}) { this.obj = obj; this.kind = kind; Object.assign(this, { on: true, r: .3, w: .3, h: .3, d: .1, stick: true, off: v() }, o); this.vel = v(); this.last = null; }
  center(out = v()) { this.obj.updateWorldMatrix(true, false); return out.copy(this.off).applyMatrix4(this.obj.matrixWorld); }
  track(dt) { const c = this.center(T1); if (this.last && dt > 0) { this.vel.copy(c).sub(this.last).divideScalar(dt); this.last.copy(c); } else this.last = c.clone(); }
  // where does the step from a to b touch it? 0..1, or -1
  test(a, b) {
    if (!this.on) return -1; this.obj.updateWorldMatrix(true, false); inv.copy(this.obj.matrixWorld).invert(); A.copy(a).applyMatrix4(inv).sub(this.off); B.copy(b).applyMatrix4(inv).sub(this.off); const k = this.kind;
    if (k === 'ball') { const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, aa = dx * dx + dy * dy + dz * dz, bb = A.x * dx + A.y * dy + A.z * dz, cc = A.lengthSq() - this.r * this.r; if (cc < 0) return 0; const D = bb * bb - aa * cc; if (D < 0 || aa < 1e-12) return -1; const t = (-bb - Math.sqrt(D)) / aa; return t >= 0 && t <= 1 ? t : -1; }
    if (k === 'box') { let t0 = 0, t1 = 1; for (const [p, q, h] of [[A.x, B.x, this.w], [A.y, B.y, this.h], [A.z, B.z, this.d]]) { const d = q - p; if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return -1; continue; } let u = (-h - p) / d, w = (h - p) / d; if (u > w) [u, w] = [w, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, w); if (t0 > t1) return -1; } return t0; }
    if (!(A.z > 0 && B.z <= 0) && !(this.both && A.z <= 0 && B.z > 0)) return -1; const t = A.z / (A.z - B.z), x = lerp(A.x, B.x, t), y = lerp(A.y, B.y, t); if (k === 'disc' ? x * x + y * y > this.r * this.r : this.shape ? !this.shape(x, y) : Math.abs(x) > this.w || Math.abs(y) > this.h) return -1; return t;
  }
  local(p) { this.obj.updateWorldMatrix(true, false); return p.clone().applyMatrix4(inv.copy(this.obj.matrixWorld).invert()).sub(this.off); }
}

// An arrow in the air. World: { h(x,z) ground height, wind: Vector3 }
export const G = 9.81;
export class Flight {
  constructor(game, p, vel, o = {}) {
    this.g = game; this.p = p.clone(); this.v = vel.clone(); this.o = o; this.t = 0; this.from = p.clone(); this.mesh = arrow(o.color, { wood: o.wood, k: o.k }); this.fire = o.fire; E.add(this.mesh); this.trail = new Trail(o.trail || '#fff6dc', o.tw || .022, 22); this.trail.m.uniforms.k.value = .5; this.pose(); this.live = true;
  }
  pose() { this.mesh.position.copy(this.p); this.mesh.quaternion.setFromUnitVectors(FWD, T1.copy(this.v).normalize()); this.mesh.rotateZ(this.t * 26); this.tip = (this.tip || v()).copy(this.p).addScaledVector(T1.copy(this.v).normalize(), ALEN * (this.o.k || 1)); }
  update(dt) {
    if (!this.live) { if (this.trail.pts.length) { this.trail.pts.length = Math.max(0, this.trail.pts.length - 2); this.trail.update(this.p, false); } return; } const n = Math.max(1, Math.ceil(dt / .009)), h = dt / n, W = this.calm ? null : this.g.windV; for (let i = 0; i < n && this.live; i++) {
      const a = this.tip.clone(); this.v.y -= G * h * (this.o.g ?? 1); if (W) { this.v.x += W.x * h; this.v.z += W.z * h; } this.p.addScaledVector(this.v, h); this.t += h; this.pose(); let best = 2, M = null; for (const m of this.g.marks) { const t = m.test(a, this.tip); if (t >= 0 && t < best) { best = t; M = m; } }
      const gy = this.g.ground(this.tip.x, this.tip.z); if (!M && this.tip.y < gy) { const u = clamp((a.y - gy) / Math.max(1e-6, a.y - this.tip.y)); const p = a.lerp(this.tip, u); this.land(p); break; }
      if (M) { const p = a.lerp(this.tip, best); this.hit(M, p); break; } if (this.t > 5 || this.p.y < -30) { this.live = false; this.mesh.visible = false; this.g.missed(this, null); }
    }
    this.trail.update(this.p, this.live); if (this.fire && this.live) E.fx.emit(2, this.tip, { vel: [0, .6, 0], spread: .5, color: ['#ffd36a', '#ff8b2b', '#ff5a1e'], size: .10, life: .35, g: 1.5, drag: 2 });
  }
  hit(M, p) {
    this.live = false; const dir = this.v.clone().normalize(), depth = M.depth ?? .12; this.at = p.clone(); this.mark = M; const r = this.g.struck(this, M, p, dir); if (r === 'through') { this.live = true; M.on = false; return; }
    if (r === 'gone' || !M.stick) { this.mesh.visible = false; return; } this.stuck(M.hold || M.obj, p, dir, depth);
  }
  stuck(obj, p, dir, depth) { this.mesh.position.copy(p).addScaledVector(dir, depth - ALEN * (this.o.k || 1)); if (obj) obj.attach(this.mesh); const q = this.mesh.quaternion.clone(), e = new THREE.Quaternion(), ax = v(rnd(-1, 1), rnd(-1, 1), 0).normalize(), m = this.mesh; E.tween(.55, (k, u) => { m.quaternion.copy(q).multiply(e.setFromAxisAngle(ax, Math.sin(u * 60) * .045 * (1 - u) ** 2)); }, x => x); }
  land(p) { this.live = false; this.at = p.clone(); const dir = this.v.clone().normalize(); if (this.g.wet?.(p)) { this.mesh.visible = false; E.fx.emit(20, p, { vel: [0, 3, 0], spread: 2, color: '#dff2ff', size: .12, life: .6, g: -9 }); Snd.splash(); } else { this.stuck(null, p, dir, .10); E.fx.dust(p, 8, this.g.dirt || '#8d8a5a', .5); Snd.thud?.(); } this.g.missed(this, p); }
  dispose() { this.mesh.removeFromParent(); this.trail.mesh.removeFromParent(); }
}
// the push needed to carry an arrow from a to b at speed s
export function solve(a, b, s, g = G, W) {
  let T = a.distanceTo(b) / s; const o = v(); for (let i = 0; i < 6; i++) { o.copy(b).sub(a); if (W) { o.x -= .5 * W.x * T * T; o.z -= .5 * W.z * T * T; } o.y += .5 * g * T * T; T = o.length() / s; } return { v: o.divideScalar(T), T };
}

// ---------------------------------------------------------------- an archer with a bow in hand
export class Archer {
  constructor(game, o) { // o: who, kit [name, a, b], left, x, z, style, color
    const k = o.kit; this.g = game; this.o = o; this.left = !!o.left; const h = this.h = game.human({ who: o.who, kit: { a: k[1], b: k[2], shorts: '#23262f', shortsB: '#23262f', legs: 'pants', style: 2, n: k[2], num: o.num ?? '', name: o.name || '' } }); h.root.position.set(o.x || 0, o.y || 0, o.z || 0); this.yaw = 0; this.k = 0; this.pull = 0; this.dir = v(0, 0, -1); this.make(); this.pose(0); h.crossfade(.01);
  }
  make() { this.bow?.g.removeFromParent(); const b = this.bow = new Bow({ style: this.o.style, color: this.o.color || this.o.kit[1], left: this.left, scale: 1 }); E.add(b.g); this.nocked?.removeFromParent(); this.nocked = arrow(this.o.kit[1] === '#f4f1e8' ? '#e8432e' : this.o.kit[1], { wood: this.o.style === 'long' }); b.g.add(this.nocked); if (this.o.fire) { const f = this.flame = new THREE.PointLight('#ff9a3c', 6, 7, 1.8); f.position.set(0, 0, ALEN + .03); this.nocked.add(f); } }
  setLeft(l) { if (l === this.left) return; this.left = l; this.o.left = l; this.make(); this.h.crossfade(.2); }
  get side() { return this.left ? 'R' : 'L'; } get draw() { return this.left ? 'L' : 'R'; }
  // k: 0 bow down, 1 bow up. dir: where it points
  pose(k) { const h = this.h, m = this.left ? -1 : 1; h.mirror = this.left; const up = k > .3; h.setBase(up ? 'archer' : 'archerRest', .28); this.turnTo = up ? m * PI / 2 : m * .55; }
  shoot() { this.bow.twang(); this.nocked.visible = false; this.reload = .5; this.after = .4; }
  update(dt, up, pull, dir) {
    const h = this.h; h.ik = {}; this.k += ((up ? 1 : 0) - this.k) * damp(9, dt); this.pose(up ? 1 : 0); if (dir) this.dir.lerp(dir, damp(16, dt)).normalize(); const base = Math.atan2(-this.dir.x, -this.dir.z); const want = base + this.turnTo + (this.yaw || 0); let d = want - h.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); h.root.rotation.y += d * damp(10, dt); this.pull = pull; if (this.reload > 0) { this.reload -= dt; if (this.reload <= 0) this.nocked.visible = true; } if (this.after > 0) this.after -= dt; h.look = this.lookAt || null;
  }
  // after the body has moved: put the hands and the bow where they belong
  late() {
    const h = this.h, k = this.k, S = this.side, D = this.draw, d = this.dir; const sh = h.pos(S === 'L' ? 'LeftArm' : 'RightArm'), s = h.scale; const right = T1.crossVectors(d, UP).normalize().clone(), up = v().crossVectors(right, d); const grip = sh.clone().addScaledVector(d, .60 * s).addScaledVector(up, -.02); // the bow arm
    const low = h.hand(S); const g = low.lerp(grip, k); h.ik = {}; h.ik[S] = { p: g.clone().addScaledVector(d, -.085 * k), w: k }; const b = this.bow; const fd = v(0, -.35, 0).add(v(-Math.sin(h.root.rotation.y - 0) * 0, 0, 0)); const aim = k > .98 ? d.clone() : d.clone().lerp(v(d.x * .5 + right.x * (this.left ? -.5 : .5), -.55, d.z * .5 + right.z * .2), 1 - k).normalize(); const X = v().crossVectors(UP, aim).normalize(), Y = v().crossVectors(aim, X), cant = (1 - k) * (this.left ? .5 : -.5); const M = new THREE.Matrix4().makeBasis(X, Y, aim); b.g.quaternion.setFromRotationMatrix(M); b.g.rotateZ(cant); b.g.position.copy(g); b.g.updateMatrixWorld(true);
    const n = b.g.localToWorld(b.nock.clone()); this.nockW = n; const face = this.after > 0 ? n.clone().addScaledVector(d, 0).lerp(h.pos(this.left ? 'LeftArm' : 'RightArm').addScaledVector(UP, .12).addScaledVector(d, -.06), clamp((.4 - this.after) / .12)) : n; h.ik[D] = { p: face.clone().addScaledVector(d, -.075), w: k * (this.after > 0 ? .9 : 1) }; h.curl[S] = lerp(.4, .92, k); h.curl[D] = this.after > 0 ? .15 : lerp(.35, .85, k); this.nocked.position.set(0, b.nock.y, b.nock.z); this.nocked.rotation.set(0, 0, 0); if (this.o.fire && this.nocked.visible) { const t = this.nocked.localToWorld(v(0, 0, ALEN)); if (Math.random() < .8) E.fx.emit(1, t, { vel: [0, .5, 0], spread: .25, color: ['#ffd36a', '#ff8b2b', '#ff5a1e'], size: .055, life: .3, g: 1.2, drag: 2 }); if (this.flame) this.flame.intensity = 5 + Math.sin(E.time.value * 21) * 1.2 + rnd(.8); }
  }
  // an arrow leaves from here
  get mouth() { return this.bow.g.localToWorld(this.bow.nock.clone()); }
  get eye() { const p = this.h.pos('Head'); return p.add(v(0, .09, 0)); }
  hide(on) { const h = this.h; this.fp = on; h.face.visible = !on; if (h.hairMesh) h.hairMesh.visible = !on; }
  // through the archer's eyes the string arm would sweep across the picture, so it is folded away
  slim(on) { for (const n of ['LeftArm', 'RightArm']) this.h.by[n].scale.setScalar(on && this.fp && n === (this.left ? 'LeftArm' : 'RightArm') ? .001 : 1); }
  dispose() { this.bow.g.removeFromParent(); }
}
