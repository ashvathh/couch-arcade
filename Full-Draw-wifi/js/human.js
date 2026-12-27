// Athletes: loading, rigging, kit shaders, motion clips, live-pose solving, IK and blending.
import * as THREE from 'three';
import { headGeo, hairGeo, faceUniforms, FACE, MOODS } from './toon.js';

export const BN = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const PAR = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const SWAP = [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 6, 7, 8, 9, 18, 19, 20, 21, 14, 15, 16, 17];
export const I = Object.fromEntries(BN.map((b, i) => [b, i]));
const N = 22;
const V = THREE.Vector3, Q = THREE.Quaternion;
const UPPER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;

export function b64buf(s) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

// ------------------------------------------------------------------ pose
export class Pose {
  constructor() { this.q = new Float32Array(N * 4); this.p = new Float32Array([0, 1, 0]); for (let i = 0; i < N; i++) this.q[i * 4 + 3] = 1; }
  copy(o) { this.q.set(o.q); this.p.set(o.p); return this; }
  get(i, out) { return out.set(this.q[i * 4], this.q[i * 4 + 1], this.q[i * 4 + 2], this.q[i * 4 + 3]); }
  set(i, q) { this.q[i * 4] = q.x; this.q[i * 4 + 1] = q.y; this.q[i * 4 + 2] = q.z; this.q[i * 4 + 3] = q.w; }
  blend(o, t, bones) {
    if (t <= 0) return this;
    const a = this.q, b = o.q, one = i => {
      const k = i * 4; let d = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3];
      const s = d < 0 ? -t : t, r = 1 - t; let l = 0;
      for (let j = 0; j < 4; j++) { a[k + j] = a[k + j] * r + b[k + j] * s; l += a[k + j] * a[k + j]; }
      l = 1 / Math.sqrt(l || 1); for (let j = 0; j < 4; j++) a[k + j] *= l;
    };
    if (bones) for (const i of bones) one(i);
    else { for (let i = 0; i < N; i++) one(i); for (let j = 0; j < 3; j++) this.p[j] += (o.p[j] - this.p[j]) * t; }
    return this;
  }
  mirror() {
    const c = this.q.slice();
    for (let i = 0; i < N; i++) { const s = SWAP[i] * 4, d = i * 4; this.q[d] = c[s]; this.q[d + 1] = -c[s + 1]; this.q[d + 2] = -c[s + 2]; this.q[d + 3] = c[s + 3]; }
    this.p[0] *= -1; return this;
  }
  rotate(i, x, y, z) { q1.setFromEuler(e1.set(x, y, z, 'YXZ')); this.get(i, q2).premultiply(q1); this.set(i, q2); return this; }
}
const q1 = new Q(), q2 = new Q(), q3 = new Q(), q4 = new Q(), e1 = new THREE.Euler();
const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), v5 = new V(), m1 = new THREE.Matrix4();

// ------------------------------------------------------------------ clips
export const Clips = { data: null, meta: null, stride: 0 };
export function sampleClip(name, t, out, mirror = false) {
  const c = Clips.meta[name]; let f = t * c.fps;
  if (c.loop) { f %= c.n; if (f < 0) f += c.n; } else f = clamp(f, 0, c.n - 1);
  const a = Math.floor(f), b = c.loop ? (a + 1) % c.n : Math.min(a + 1, c.n - 1), u = f - a, S = Clips.stride, D = Clips.data, A = (c.o + a) * S, B = (c.o + b) * S, q = out.q;
  for (let i = 0; i < N; i++) {
    const s = i === 0 ? 84 : (i - 1) * 4, k = i * 4; let d = 0; for (let j = 0; j < 4; j++) d += D[A + s + j] * D[B + s + j];
    const g = d < 0 ? -u : u; let l = 0; for (let j = 0; j < 4; j++) { q[k + j] = D[A + s + j] * (1 - u) + D[B + s + j] * g; l += q[k + j] ** 2; }
    l = 1 / Math.sqrt(l || 1); for (let j = 0; j < 4; j++) q[k + j] *= l;
  }
  for (let j = 0; j < 3; j++) out.p[j] = (D[A + 88 + j] * (1 - u) + D[B + 88 + j] * u) / 32767 * 3;
  return mirror ? out.mirror() : out;
}
export const clipLen = n => (Clips.meta[n].n - 1) / Clips.meta[n].fps;

// ------------------------------------------------------------------ solving a pose from limb directions
// d: {hipX, up, shX, up2, LA, LF, RA, RF, LU, LL, RU, RL, face} unit vectors, athlete faces +Z, left is +X
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const basis = (x, y, z, out) => out.setFromRotationMatrix(m1.makeBasis(x, y, z));
const T_LA = basis(new V(1, 0, 0), new V(0, -1, 0), new V(0, 0, -1), new Q()).invert(), T_RA = basis(new V(-1, 0, 0), new V(0, 1, 0), new V(0, 0, -1), new Q()).invert();
const T_LEG = basis(new V(0, -1, 0), new V(1, 0, 0), new V(0, 0, 1), new Q()).invert();
const lastH = new WeakMap();
const W = Array.from({ length: N }, () => new Q());
function limb(dir, hinge, T, out) { v3.copy(dir).normalize(); v4.copy(hinge).addScaledVector(v3, -hinge.dot(v3)); if (v4.lengthSq() < 1e-6) v4.set(-v3.y, v3.x, 0); v4.normalize(); v5.crossVectors(v3, v4); return basis(v3, v4, v5, out).multiply(T); }
export function solvePose(d, out, mem = d) {
  let H = lastH.get(mem); if (!H) { H = { L: new V(0, -1, 0), R: new V(0, 1, 0) }; lastH.set(mem, H); }
  const frame = (xa, up, q) => { v2.copy(up).normalize(); v1.copy(xa).addScaledVector(v2, -xa.dot(v2)).normalize(); v3.crossVectors(v1, v2); return basis(v1, v2, v3, q); };
  frame(d.hipX, d.up, W[0]); frame(d.shX, d.up2 || d.up, W[3]);
  q1.copy(W[0]).invert().multiply(W[3]);
  q2.identity().slerp(q1, .34); W[1].copy(W[0]).multiply(q2); q2.identity().slerp(q1, .67); W[2].copy(W[0]).multiply(q2);
  // head
  if (d.face) { v1.copy(d.face).normalize(); q2.setFromAxisAngle(Y, clamp(Math.atan2(v1.x, v1.z), -1.1, 1.1)); q3.setFromAxisAngle(X, clamp(-Math.asin(clamp(v1.y, -1, 1)), -.6, .6)); W[5].copy(q2).multiply(q3); } else W[5].copy(W[3]);
  W[4].copy(W[3]).slerp(W[5], .5);
  for (const s of ['L', 'R']) {
    const L = s === 'L', A = d[s + 'A'], F = d[s + 'F'], h = H[s], o = L ? 6 : 10;
    v1.crossVectors(A, F); const bend = v1.length();
    const def = v2.set(0, L ? -1 : 1, 0).applyQuaternion(W[3]);
    if (bend > .12) { v1.divideScalar(bend); if (v1.dot(h) < -.2 && bend < .3) v1.copy(h); h.lerp(v1, .5).normalize(); } else h.lerp(def, .06).normalize();
    // clavicle follows the arm upwards
    v1.copy(A).applyQuaternion(q1.copy(W[3]).invert()); const lift = clamp(v1.y, -.5, 1) * .42;
    W[o].copy(W[3]).multiply(q1.setFromAxisAngle(Z, L ? lift : -lift));
    limb(A, h, L ? T_LA : T_RA, W[o + 1]); limb(F, h, L ? T_LA : T_RA, W[o + 2]);
    W[o + 3].copy(W[o + 2]);
    const U = d[s + 'U'], S = d[s + 'L_'], p = L ? 14 : 18;
    v1.crossVectors(U, S); v2.copy(X).applyQuaternion(W[0]); const kb = v1.length(); if (kb > .15 && v1.dot(v2) > 0) v2.lerp(v1.divideScalar(kb), clamp((kb - .15) * 2) * .7).normalize();
    v1.copy(v2); limb(U, v1, T_LEG, W[p]); limb(S, v1, T_LEG, W[p + 1]);
    // feet stay flat-ish, pointing with the shin's heading
    v1.set(0, 0, 1).applyQuaternion(W[p + 1]); v1.y = 0; if (v1.lengthSq() < .01) v1.set(0, 0, 1).applyQuaternion(W[0]).setY(0); v1.normalize();
    q1.setFromUnitVectors(Z, v1); W[p + 2].copy(W[p + 1]).slerp(q1, .75); W[p + 3].copy(W[p + 2]);
  }
  for (let i = 0; i < N; i++) out.set(i, PAR[i] < 0 ? W[i] : q1.copy(W[PAR[i]]).invert().multiply(W[i]));
  return out;
}
const n3 = a => new V(a[0], a[1], a[2]).normalize();
// Hand-authored pose: yaw/pitch/roll of hips & chest plus limb directions
export function makePose(k) {
  const hy = k.hip || [0, 0, 0], cy = k.chest || hy, r = (e, v) => v.applyEuler(new THREE.Euler(e[1], e[0], e[2], 'YXZ'));
  const d = { hipX: r(hy, new V(1, 0, 0)), up: r([hy[0], hy[1], hy[2]], new V(0, 1, 0)), shX: r(cy, new V(1, 0, 0)), up2: r(cy, new V(0, 1, 0)), face: n3(k.face || [0, 0, 1]), LA: n3(k.LA || [.25, -1, .05]), LF: n3(k.LF || [.1, -1, .25]), RA: n3(k.RA || [-.25, -1, .05]), RF: n3(k.RF || [-.1, -1, .25]), LU: n3(k.LU || [.08, -1, .05]), LL_: n3(k.LL || [.02, -1, -.05]), RU: n3(k.RU || [-.08, -1, .05]), RL_: n3(k.RL || [-.02, -1, -.05]) };
  const p = new Pose(); solvePose(d, p, {}); solvePose(d, p, d); p.p[1] = k.y ?? 1; p.p[0] = k.x || 0; p.p[2] = k.z || 0; return p;
}

const ease = t => t * t * (3 - 2 * t);
// Keyframed moves. Times in seconds; "hit" is the contact moment.
const READY = { LU: [.28, -1, .32], LL: [.12, -1, -.35], RU: [-.28, -1, .32], RL: [-.12, -1, -.35], hip: [0, .12, 0], chest: [0, .3, 0], y: .93 };
const M = (o) => ({ ...READY, ...o });
export const Moves = {
  ready: { loop: 1, len: 1, keys: [[0, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  forehand: { hit: .3, len: .85, keys: [[0, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })], [.16, M({ hip: [-.5, .1, 0], chest: [-1.0, .2, 0], LA: [-.1, -.3, 1], LF: [-.7, .2, .6], RA: [-.85, -.45, -.5], RF: [-.75, -.05, -.65] })], [.3, M({ hip: [.1, .12, 0], chest: [.15, .22, 0], LA: [.7, -.6, .3], LF: [-.3, .2, .8], RA: [-.62, -.45, .65], RF: [-.35, .05, .95] })], [.46, M({ hip: [.4, .1, 0], chest: [.8, .2, 0], LA: [.7, -.7, -.1], LF: [.1, -.2, .9], RA: [.25, -.05, 1], RF: [.65, .75, .3] })], [.85, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  backhand: { hit: .3, len: .85, keys: [[0, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })], [.16, M({ hip: [.45, .1, 0], chest: [.95, .22, 0], LA: [.8, -.4, .1], LF: [.4, -.1, .8], RA: [.55, -.45, .75], RF: [.95, -.05, -.1] })], [.3, M({ hip: [.05, .12, 0], chest: [.25, .22, 0], LA: [.8, -.55, 0], LF: [.6, 0, .6], RA: [-.15, -.35, .9], RF: [-.2, .1, 1] })], [.46, M({ hip: [-.3, .1, 0], chest: [-.45, .15, 0], LA: [.7, -.7, -.2], LF: [.5, -.4, .6], RA: [-.85, .1, .45], RF: [-.8, .55, .25] })], [.85, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  smash: { hit: .34, len: .9, keys: [[0, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })], [.2, M({ hip: [-.45, -.08, 0], chest: [-.8, -.18, .12], LA: [.4, .85, .45], LF: [.15, 1, .25], RA: [-.9, .25, -.4], RF: [-.1, .75, -.7], y: .97, face: [0, .5, 1] })], [.34, M({ hip: [0, 0, 0], chest: [.15, .1, 0], LA: [.6, -.1, .5], LF: [.1, -.2, .9], RA: [-.25, .95, .35], RF: [-.05, .95, .4], y: 1, LU: [.1, -1, .1], LL: [.05, -1, -.1], RU: [-.15, -1, 0], RL: [-.05, -1, -.2] })], [.52, M({ hip: [.35, .2, 0], chest: [.65, .5, 0], LA: [.7, -.7, 0], LF: [0, -.6, .7], RA: [.25, -.35, 1], RF: [.5, -.95, .25] })], [.9, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  bump: { hit: .26, len: .75, keys: [[0, M({ LA: [.3, -.8, .55], LF: [-.1, -.2, 1], RA: [-.3, -.8, .55], RF: [.1, -.2, 1] })], [.14, M({ y: .84, LU: [.35, -1, .7], RU: [-.35, -1, .7], LL: [.1, -1, -.55], RL: [-.1, -1, -.55], chest: [0, .45, 0], LA: [-.12, -.85, .7], LF: [-.3, -.75, .8], RA: [.12, -.85, .7], RF: [.3, -.75, .8] })], [.26, M({ y: .93, chest: [0, .2, 0], LA: [-.15, -.45, 1], LF: [-.3, -.25, 1], RA: [.15, -.45, 1], RF: [.3, -.25, 1] })], [.4, M({ y: .97, chest: [0, .1, 0], LA: [-.15, -.15, 1], LF: [-.3, .05, 1], RA: [.15, -.15, 1], RF: [.3, .05, 1] })], [.75, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  set: { hit: .26, len: .75, keys: [[0, M({ LA: [.5, -.4, .6], LF: [-.2, .8, .6], RA: [-.5, -.4, .6], RF: [.2, .8, .6] })], [.14, M({ y: .88, LA: [.65, .1, .55], LF: [-.35, 1, .1], RA: [-.65, .1, .55], RF: [.35, 1, .1], face: [0, .8, 1] })], [.26, M({ y: .98, chest: [0, 0, 0], LA: [.4, .85, .4], LF: [-.15, 1, .1], RA: [-.4, .85, .4], RF: [.15, 1, .1], face: [0, .9, 1] })], [.4, M({ y: 1, chest: [0, -.05, 0], LA: [.25, 1, .3], LF: [.1, 1, .2], RA: [-.25, 1, .3], RF: [-.1, 1, .2], face: [0, .9, 1] })], [.75, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  block: { hit: .2, len: .8, keys: [[0, M({ LA: [.4, -.2, .5], LF: [-.1, 1, .3], RA: [-.4, -.2, .5], RF: [.1, 1, .3] })], [.2, { LA: [.25, 1, .22], LF: [.05, 1, .15], RA: [-.25, 1, .22], RF: [-.05, 1, .15], LU: [.08, -1, 0], RU: [-.08, -1, 0], LL: [.03, -1, -.2], RL: [-.03, -1, -.2], face: [0, .4, 1] }], [.55, { LA: [.25, 1, .22], LF: [.05, 1, .15], RA: [-.25, 1, .22], RF: [-.05, 1, .15], face: [0, .4, 1] }], [.8, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  header: { hit: .24, len: .7, keys: [[0, M({ LA: [.7, -.6, .1], LF: [.3, -.2, .8], RA: [-.7, -.6, .1], RF: [-.3, -.2, .8] })], [.13, { chest: [0, -.35, 0], hip: [0, -.12, 0], LA: [.8, -.1, -.2], LF: [.5, .4, .6], RA: [-.8, -.1, -.2], RF: [-.5, .4, .6], LU: [.1, -1, -.15], RU: [-.1, -1, -.15], LL: [0, -1, -.5], RL: [0, -1, -.5], face: [0, .5, 1] }], [.24, { chest: [0, .35, 0], hip: [0, .1, 0], LA: [.8, -.4, -.3], LF: [.5, -.2, .5], RA: [-.8, -.4, -.3], RF: [-.5, -.2, .5], face: [0, -.1, 1] }], [.7, M({ LA: [.5, -.8, .35], LF: [-.2, .1, 1], RA: [-.5, -.8, .35], RF: [.2, .1, 1] })]] },
  diveL: { hit: .32, len: 1.5, keys: [[0, M({ LA: [.6, -.5, .5], LF: [0, .3, 1], RA: [-.6, -.5, .5], RF: [0, .3, 1] })], [.16, M({ y: .85, hip: [0, .1, -.35], chest: [0, .2, -.5], LA: [1, .3, .3], LF: [.7, .8, .2], RA: [-.3, -.2, 1], RF: [.7, .6, .4] })], [.32, { y: .95, hip: [0, 0, -1.25], chest: [0, 0, -1.4], LA: [1, .45, .15], LF: [1, .5, .1], RA: [.75, .75, .3], RF: [1, .5, .2], LU: [-.9, -.35, .1], LL: [-.7, -.6, -.4], RU: [-1, -.05, 0], RL: [-1, .1, -.1] }], [.62, { y: .22, hip: [0, 0, -1.5], chest: [0, 0, -1.5], LA: [1, .12, .15], LF: [1, .1, .1], RA: [.8, .5, .4], RF: [1, 0, .3], LU: [-1, -.1, .2], LL: [-.8, -.1, -.5], RU: [-1, .05, 0], RL: [-1, 0, -.1] }], [1.5, { y: .2, hip: [0, 0, -1.5], chest: [0, 0, -1.5], LA: [1, .12, .15], LF: [1, .1, .1], RA: [.8, .3, .4], RF: [1, 0, .3], LU: [-1, -.1, .2], LL: [-.8, -.1, -.5], RU: [-1, .05, 0], RL: [-1, 0, -.1] }]] },
  hike: { hit: .2, len: .6, keys: [[0, { y: .68, hip: [0, .7, 0], chest: [0, 1.15, 0], LU: [.4, -.7, .9], RU: [-.4, -.7, .9], LL: [.1, -1, -.65], RL: [-.1, -1, -.65], LA: [.2, -1, .2], LF: [0, -1, .2], RA: [-.2, -1, .2], RF: [0, -1, .2], face: [0, .3, 1] }], [.6, { y: .68, hip: [0, .7, 0], chest: [0, 1.1, 0], LU: [.4, -.7, .9], RU: [-.4, -.7, .9], LL: [.1, -1, -.65], RL: [-.1, -1, -.65], LA: [.3, -1, .3], LF: [0, -.8, .8], RA: [-.3, -1, .3], RF: [0, -.8, .8], face: [0, .3, 1] }]] },
  tuck: { loop: 1, len: 1, keys: [[0, { y: .62, hip: [0, .75, 0], chest: [0, 1.2, 0], LU: [.14, -.62, 1], RU: [-.14, -.62, 1], LL: [.06, -1, -.62], RL: [-.06, -1, -.62], LA: [.1, -.55, 1], LF: [-.2, .1, 1], RA: [-.1, -.55, 1], RF: [.2, .1, 1], face: [0, .1, 1] }]] },
  skiStand: { loop: 1, len: 1, keys: [[0, { y: .88, hip: [0, .2, 0], chest: [0, .45, 0], LU: [.14, -1, .5], RU: [-.14, -1, .5], LL: [.05, -1, -.4], RL: [-.05, -1, -.4], LA: [.5, -.75, .5], LF: [.05, -.15, 1], RA: [-.5, -.75, .5], RF: [-.05, -.15, 1] }]] },
  crouchStart: { loop: 1, len: 1, keys: [[0, { y: .62, hip: [0, 1.35, 0], chest: [0, 1.6, 0], LU: [.1, -.35, 1], LL: [.05, -.75, -.8], RU: [-.1, -.9, .25], RL: [-.05, -.45, -1], LA: [.12, -1, .1], LF: [.02, -1, .1], RA: [-.12, -1, .1], RF: [-.02, -1, .1], face: [0, -.5, 1] }]] },
  guard: { loop: 1, len: 1, keys: [[0, M({ hip: [-.35, .05, 0], chest: [-.4, .18, 0], LA: [.35, -.75, .6], LF: [-.25, .85, .55], RA: [-.35, -.9, .3], RF: [.25, .95, .4], LU: [.2, -1, .3], LL: [.05, -1, -.2], RU: [-.3, -1, -.05], RL: [-.1, -1, -.35], y: .95 })]] },
  bodyguard: { loop: 1, len: 1, keys: [[0, M({ hip: [-.35, .1, 0], chest: [-.4, .4, 0], LA: [.25, -1, .35], LF: [-.45, .25, .8], RA: [-.25, -1, .35], RF: [.45, .25, .8], y: .92 })]] },
  jabL: { hit: .14, len: .4, keys: [[0, 'guard'], [.14, M({ hip: [-.55, .05, 0], chest: [-.9, .2, 0], LA: [.12, .02, 1], LF: [-.05, .06, 1], RA: [-.35, -.85, .35], RF: [.25, .95, .4], y: .95 })], [.4, 'guard']] },
  crossR: { hit: .18, len: .5, keys: [[0, 'guard'], [.07, M({ hip: [-.6, .05, 0], chest: [-.85, .15, 0], LA: [.35, -.75, .6], LF: [-.25, .85, .55], RA: [-.6, -.7, -.1], RF: [.1, .7, .7] })], [.18, M({ hip: [.15, .1, 0], chest: [.65, .25, 0], LA: [.45, -.8, .3], LF: [-.25, .9, .4], RA: [-.08, .04, 1], RF: [.08, .06, 1], y: .94 })], [.5, 'guard']] },
  hookBodyR: { hit: .2, len: .55, keys: [[0, 'guard'], [.09, M({ hip: [-.6, .2, 0], chest: [-.8, .45, 0], RA: [-.8, -.6, -.2], RF: [0, -.1, 1], LA: [.35, -.75, .6], LF: [-.25, .85, .55], y: .88 })], [.2, M({ hip: [.2, .25, 0], chest: [.5, .55, 0], RA: [-.35, -.5, .9], RF: [.35, -.05, 1], LA: [.45, -.8, .3], LF: [-.25, .9, .4], y: .86 })], [.55, 'guard']] },
  hookBodyL: { hit: .2, len: .55, keys: [[0, 'guard'], [.09, M({ hip: [0, .2, 0], chest: [.2, .45, 0], LA: [.8, -.6, -.1], LF: [0, -.1, 1], RA: [-.35, -.9, .3], RF: [.25, .95, .4], y: .88 })], [.2, M({ hip: [-.55, .25, 0], chest: [-.85, .55, 0], LA: [.35, -.5, .9], LF: [-.35, -.05, 1], RA: [-.35, -.9, .3], RF: [.25, .95, .4], y: .86 })], [.55, 'guard']] },
  hitHead: { hit: .06, len: .45, keys: [[0, 'guard'], [.09, M({ hip: [-.2, -.05, 0], chest: [-.1, -.35, .1], face: [.5, .6, .8], LA: [.5, -.7, .3], LF: [-.1, .5, .8], RA: [-.5, -.8, .1], RF: [.1, .5, .8], y: .95 })], [.45, 'guard']] },
  hitBody: { hit: .06, len: .5, keys: [[0, 'guard'], [.1, M({ hip: [-.3, .3, 0], chest: [-.35, .75, 0], face: [0, -.3, 1], LA: [.2, -1, .4], LF: [-.4, .1, .9], RA: [-.2, -1, .4], RF: [.4, .1, .9], y: .86 })], [.5, 'guard']] },
  fall: { hit: .5, len: 1.1, keys: [[0, 'guard'], [.2, { y: .9, hip: [0, -.35, .1], chest: [0, -.55, .15], face: [.2, .8, .5], LA: [.8, .2, .3], LF: [.4, .5, .6], RA: [-.8, .1, .3], RF: [-.4, .5, .6], LU: [.1, -1, .4], LL: [0, -1, .1], RU: [-.1, -1, .3], RL: [0, -1, .1] }], [.55, { y: .3, z: -.35, hip: [0, -1.25, 0], chest: [0, -1.35, 0], face: [0, 1, 0], LA: [1, .1, .1], LF: [.8, .1, -.4], RA: [-1, .1, .1], RF: [-.8, .1, -.4], LU: [.2, .1, 1], LL: [0, -.6, .8], RU: [-.2, .2, 1], RL: [0, -.7, .7] }], [.75, { y: .13, z: -.4, hip: [0, -1.52, 0], chest: [0, -1.52, 0], face: [.2, 1, 0], LA: [1, .02, -.3], LF: [.9, 0, -.5], RA: [-1, .02, -.2], RF: [-.8, 0, -.6], LU: [.2, .02, 1], LL: [.1, -.02, 1], RU: [-.2, .18, 1], RL: [-.1, -.25, 1] }], [1.1, { y: .13, z: -.4, hip: [0, -1.52, 0], chest: [0, -1.52, 0], face: [.2, 1, 0], LA: [1, .02, -.3], LF: [.9, 0, -.5], RA: [-1, .02, -.2], RF: [-.8, 0, -.6], LU: [.2, .02, 1], LL: [.1, -.02, 1], RU: [-.2, .18, 1], RL: [-.1, -.25, 1] }]] },
  dart: { hit: .3, len: .8, keys: [[0, { hip: [-.7, 0, 0], chest: [-.7, .05, 0], LA: [.4, -1, 0], LF: [.1, -1, .2], RA: [-.15, -.1, 1], RF: [.05, 1, .15], LU: [.15, -1, -.12], RU: [-.1, -1, .2], face: [0, 0, 1] }], [.18, { hip: [-.7, 0, 0], chest: [-.7, 0, 0], LA: [.4, -1, 0], LF: [.1, -1, .2], RA: [-.15, 0, 1], RF: [.05, 1, -.35], LU: [.15, -1, -.12], RU: [-.1, -1, .2] }], [.3, { hip: [-.65, .05, 0], chest: [-.6, .1, 0], LA: [.4, -1, 0], LF: [.1, -1, .2], RA: [-.1, .12, 1], RF: [0, .25, 1], LU: [.15, -1, -.18], RU: [-.1, -1, .2] }], [.8, { hip: [-.7, 0, 0], chest: [-.7, .05, 0], LA: [.4, -1, 0], LF: [.1, -1, .2], RA: [-.15, -.1, 1], RF: [.05, 1, .15], LU: [.15, -1, -.12], RU: [-.1, -1, .2] }]] },
  handsUp: { loop: 1, len: 1, keys: [[0, M({ LA: [.35, .55, .75], LF: [-.1, .85, .5], RA: [-.35, .55, .75], RF: [.1, .85, .5], face: [0, .5, 1] })]] },
  carry: { loop: 1, len: 1, keys: [[0, { RA: [-.2, -.95, .15], RF: [.35, .25, .9] }]] },
  sit: { loop: 1, len: 1, keys: [[0, { y: .5, LU: [.12, -.1, 1], RU: [-.12, -.1, 1], LL: [.03, -1, -.05], RL: [-.03, -1, -.05], chest: [0, .12, 0], LA: [.25, -.9, .35], LF: [-.15, -.35, .9], RA: [-.25, -.9, .35], RF: [.15, -.35, .9] }]] },
};
const poseCache = new Map();
const keyPose = k => { if (typeof k === 'string') k = Moves[k].keys[0][1]; let p = poseCache.get(k); if (!p) poseCache.set(k, p = makePose(k)); return p; };
export function sampleMove(name, t, out, mirror) {
  const m = Moves[name], K = m.keys; if (m.loop) t = 0; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  out.copy(keyPose(K[i][1])); if (K.length > 1) { const u = clamp((t - K[i][0]) / (K[i + 1][0] - K[i][0])); out.blend(keyPose(K[i + 1][1]), i === 0 ? ease(u) : u); }
  return mirror ? out.mirror() : out;
}

// ------------------------------------------------------------------ materials
const HEAD = `varying vec3 vR; varying vec3 vRN; varying vec2 vQ;
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 bumpN(vec3 n,vec3 vp,float h){vec3 a=dFdx(vp),b=dFdy(vp);vec3 r1=cross(b,n),r2=cross(n,a);float d=dot(a,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*n-g);}
`;
function patch(mat, frag, uniforms, extra = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; varying vec3 vRN; varying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position; vRN=normal; vQ=uv;');
    const u = Object.keys(uniforms).map(k => { const v = uniforms[k].value; return `uniform ${v?.isColor ? 'vec3' : v?.isTexture ? 'sampler2D' : v?.isVector4 ? 'vec4' : 'float'} ${k};`; }).join('\n');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + u + '\n' + HEAD + (frag.fn || ''))
      .replace('#include <map_fragment>', frag.color || '').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (frag.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (frag.normal || ''))
      .replace('#include <opaque_fragment>', (frag.end || '') + '\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => (extra.key || 'k') + (extra.key2 || ''); return mat;
}
const col = c => new THREE.Color(c);
const TEX = new Map(); let texBase = 'assets/tex/';
export function tex(name, srgb = true) { if (TEX.has(name)) return TEX.get(name); const t = new THREE.Texture(); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; const im = new Image(); t.ready = new Promise(ok => { im.onload = () => { t.image = im; t.needsUpdate = true; ok(); }; im.onerror = ok; }); im.src = texBase + name + '.webp'; TEX.set(name, t); return t; }
const RIMFX = `{ float fr=pow(1.-saturate(dot(normalize(vViewPosition),normal)),2.6); outgoingLight+=diffuseColor.rgb*vec3(.75,.34,.24)*fr*.42*(1.-sockM)*min(1.,length(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)); }`;
function skinMat(o) {
  const U = { uSkin: { value: col(o.skin) }, uSock: { value: col(o.sock || '#f4f4f2') }, uSockTop: { value: o.sockTop ?? .17 }, uBand: { value: col(o.band || '#ffffff') }, uBandOn: { value: o.band ? 1 : 0 }, uWr: { value: o.wrist }, uCover: { value: new THREE.Vector4(o.long ? 1 : 0, o.pants ? .135 : .66, 0, 0) } };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: .55 }), {
    color: `float ax=abs(vR.x),sockM=0.; if(vR.y>uCover.y&&vR.y<1.395&&ax<.30)discard; if(uCover.x>.5&&ax>.22&&ax<uWr-.02)discard; vec3 c=uSkin*(.97+.05*n3(vR*60.)); vec3 warm=uSkin*vec3(1.06,.74,.68); c=mix(c,warm,.28*smoothstep(uWr+.10,uWr+.17,ax)*step(1.2,vR.y)); c=mix(c,warm,.16*exp(-pow((vR.y-.50)/.045,2.))*step(0.,vRN.z)); c=mix(c,c*.80,smoothstep(1.505,1.56,vR.y));
    sockM=smoothstep(uSockTop+.002,uSockTop-.002,vR.y); vec3 sk=uSock*(.90+.10*sin(vR.y*700.)); sk*=1.-.25*smoothstep(.006,.002,abs(vR.y-uSockTop+.012)); c=mix(c,sk,sockM);
    if(uBandOn>.5){float wb=smoothstep(.030,.028,abs(ax-uWr+.045))*step(1.3,vR.y); c=mix(c,uBand*(.93+.07*sin(vR.x*1100.)),wb); sockM=max(sockM,wb);} diffuseColor.rgb*=c;`,
    rough: `roughnessFactor=mix(.60,.95,sockM);`, normal: `normal=bumpN(normal,-vViewPosition,sockM*.0004*sin(vR.y*700.));`, end: RIMFX
  }, U, { key: 'skin' });
  m.userData.U = U; return m;
}
function faceMat(c) {
  const U = faceUniforms({ ...c, ...c.face }); const m = patch(new THREE.MeshStandardMaterial({ roughness: .55 }), { fn: FACE, color: `float gl=0.,sockM=0.; diffuseColor.rgb*=drawFace(vR,vQ,gl);`, rough: `roughnessFactor=mix(.60,.10,gl);`, end: RIMFX.replace('(1.-sockM)', '(1.-gl)') }, U, { key: 'face' }); m.userData.U = U; return m;
}
function hairMat(c, band) {
  const U = { uH: { value: col(c.hair) }, uBd: { value: col(band) } }; const m = patch(new THREE.MeshStandardMaterial({ roughness: .5, side: THREE.DoubleSide, envMapIntensity: .8 }), { color: `vec3 c=uH*(.50+.62*smoothstep(.05,.95,vQ.x))*(.88+.24*n3(vR*vec3(90.,34.,60.))); float rg=.0; if(vQ.x>4.){c=uBd;} diffuseColor.rgb*=c*(gl_FrontFacing?1.:.5);`, rough: `roughnessFactor=mix(.62,.40,smoothstep(.3,1.,vQ.x));`, end: `{ float fr=pow(1.-saturate(dot(normalize(vViewPosition),normal)),3.); outgoingLight+=uH*fr*.30*min(1.,length(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*2.); }` }, U, { key: 'hair' }); m.userData.U = U; return m;
}
const numTex = new Map();
function numberTexture(n, name) {
  const k = n + '|' + name; if (numTex.has(k)) return numTex.get(k);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fff'; g.textAlign = 'center';
  if (n !== '') { g.font = '800 190px "Sofia Sans Extra Condensed", "Arial Narrow", Impact, sans-serif'; g.textBaseline = 'middle'; g.fillText(String(n), 128, name ? 152 : 136); }
  if (name) { g.font = '800 44px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif'; g.textBaseline = 'alphabetic'; g.fillText(name.toUpperCase(), 128, 46); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; numTex.set(k, t); return t;
}
function clothMat(o) {
  const U = { uA: { value: col(o.a) }, uB: { value: col(o.b) }, uN: { value: col(o.n || o.b) }, uNum: { value: numberTexture(o.num ?? '', o.name || '') }, uStyle: { value: o.style || 0 }, uTop: { value: o.top ? 1 : 0 }, uSh: { value: o.sh || .185 }, uPuff: { value: o.puff || 0 } };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: o.rough ?? .82, side: THREE.DoubleSide }), {
    color: `vec3 c=uA; float ax=abs(vR.x);
    if(uTop>.5){ float ta=(ax-uSh)/.185; float sleeve=step(uSh+.01,ax)*step(1.3,vR.y);
      if(uStyle>.5&&uStyle<1.5){ c=mix(c,uB,step(.5,fract(vR.x*9.+.25))*(1.-sleeve)); }
      else if(uStyle>1.5&&uStyle<2.5){ float sp=smoothstep(.128,.132,ax)*(1.-sleeve); c=mix(c,uB,sp*step(vR.y,1.36)); }
      else if(uStyle>2.5&&uStyle<3.5){ c=mix(c,uB,sleeve); }
      else if(uStyle>3.5&&uStyle<4.5){ c=mix(c,uB,smoothstep(.002,-.002,abs(vR.y-1.25-vR.x*.35)-.045)*(1.-sleeve)); }
      if(sleeve>.5) c=mix(c,uB,smoothstep(.0205,.0190,vQ.y)*(1.-uPuff)); float cl=smoothstep(.0225,.0210,vQ.x); c=mix(c,uB*(1.-.16*smoothstep(.0030,.0010,abs(vQ.x-.0205))),cl);
      if(ax<.15){ vec2 q=vRN.z<0.?vec2(.5-vR.x/.27,(vR.y-1.145)/.27):vec2(.5+(vR.x-.0)/.15,(vR.y-1.215)/.15); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&abs(vRN.z)>.25&&(vRN.z<0.||uStyle<8.)) c=mix(c,uN,texture2D(uNum,q).r); }
    } else { c=mix(c,uB,smoothstep(.1035,.1055,ax-.055*smoothstep(1.,.85,vR.y)*.8)*step(abs(vR.z+.005),.024)); c=mix(c,uB*.9,step(1.008,vR.y)); }
    if(uPuff>.5){ float r=abs(fract(uTop>.5&&ax>uSh?ax*13.:vR.y*13.)-.5); c*=.82+.2*smoothstep(.0,.12,r); }
    if(!gl_FrontFacing)c*=.45; diffuseColor.rgb*=c*(.94+.08*n3(vR*30.));`,
    normal: `{ float w=n3(vec3(vR.x*14.+vR.z*9.,vR.y*20.,vR.z*14.))*.0055+n3(vR*46.)*.0017; float wv=sin(vR.x*1900.)*sin(vR.y*1900.)*.00003; if(uPuff>.5){float r=abs(fract(uTop>.5&&abs(vR.x)>uSh?abs(vR.x)*13.:vR.y*13.)-.5); w+=.010*sqrt(r*2.);} normal=bumpN(normal,-vViewPosition,w+wv); }`
  }, U, { key: 'cloth' });
  m.userData.U = U; return m;
}
function shoeMat(o) {
  const U = { uA: { value: col(o.a || '#f6f5f0') }, uB: { value: col(o.b || '#d8412b') } }; const m = new THREE.MeshStandardMaterial({ roughness: .6, map: tex('shoe') });
  return patch(m, { color: `vec4 tx=texture2D(map,vMapUv); float so=smoothstep(.0305,.0290,vR.y),toe=smoothstep(.168,.172,vR.z+vR.y*.55); vec3 c=mix(uB,uA,max(so,toe)); c=mix(c,uA,smoothstep(.0030,.0020,abs(fract((vR.z-.02)*34.)-.5)/34.-.0045)*step(.03,vR.z)*step(vR.z,.128)*step(.55,vRN.y)*step(.05,vR.y)); c*=mix(1.,.55,smoothstep(.0020,.0008,abs(vR.y-.0300))); float sk=smoothstep(.100,.103,vR.y); c=mix(c,uA*(.92+.08*sin(vR.y*700.)),sk); c*=1.-.35*smoothstep(.003,.0,abs(vR.y-.1015)); c=mix(c,uB*.55,step(vR.y,.006)); c*=mix(1.,tx.r,.35); diffuseColor.rgb*=c;` }, U, { key: 'shoe' });
}
// ------------------------------------------------------------------ cast
export const CAST = {
  arjun: { name: 'Arjun', skin: '#b87a4c', hair: '#2a1a12', style: 'quiff', browC: '#1c110b', h: 1, face: { iris: '#5b3216', browT: 1.25, jaw: .20, nose: 1.1, beard: .0, chin: .010 } },
  kofi: { name: 'Kofi', skin: '#6a3f28', hair: '#1c1310', style: 'afro', browC: '#100a08', h: 1.05, face: { iris: '#3f2413', browT: 1.2, jaw: .16, nose: 1, noseW: 1.3, beard: .85, lip: '#7a3d35', lipK: .35, chin: .009 } },
  mateo: { name: 'Mateo', skin: '#d79a6c', hair: '#3b2416', style: 'crop', browC: '#2c1a10', h: 1.01, face: { iris: '#7a4a1e', browT: 1.3, jaw: .18, nose: 1.15, beard: .55, chin: .011 } },
  ren: { name: 'Ren', skin: '#e8b88e', hair: '#1d1a1c', style: 'fringe', browC: '#1a1412', h: .98, face: { iris: '#4a2b16', browT: .95, jaw: .25, nose: .75, tilt: .16, eye: .94 } },
  lars: { name: 'Lars', skin: '#f0bd9c', hair: '#d9a24e', style: 'sweep', browC: '#9c6c30', h: 1.04, face: { iris: '#2f74b5', browT: 1.1, jaw: .17, nose: 1.05, chin: .012 } },
  maya: { name: 'Maya', skin: '#c4875a', hair: '#36201a', style: 'pony', browC: '#24140e', h: .95, face: { iris: '#6b4020', browT: .8, lash: 1, jaw: .32, nose: .75, noseW: .85, lip: '#b8473f', lipK: .8, chin: .004, eye: 1.08 } },
  zuri: { name: 'Zuri', skin: '#744630', hair: '#1a1211', style: 'bun', browC: '#120b09', h: .97, face: { iris: '#452814', browT: .8, lash: 1, jaw: .30, nose: .8, noseW: 1.1, lip: '#a03c3c', lipK: .8, chin: .004, eye: 1.08 } },
  elin: { name: 'Elin', skin: '#f6c7ac', hair: '#e2602a', style: 'long', browC: '#a8501f', h: .97, face: { iris: '#3f8f63', browT: .75, lash: .9, jaw: .31, nose: .72, noseW: .85, lip: '#c9554b', lipK: .7, chin: .004, freck: .75, eye: 1.08 } },
  hana: { name: 'Hana', skin: '#f0c49c', hair: '#201b20', style: 'bob', browC: '#1c1514', h: .92, face: { iris: '#4a2b18', browT: .75, lash: 1, jaw: .33, nose: .62, noseW: .85, lip: '#c44f4c', lipK: .75, chin: .003, tilt: .15, eye: 1.05 } },
};
const TALL = .95; // big heads: scale the whole player so they stand as tall as before
const models = {};
// Bodies load one by one, so the first archer can be on the screen while the others are still on their way.
let moves = null; export const hasBody = id => !!models[id];
export async function loadHumans(base = 'assets/', ids = Object.keys(CAST)) {
  texBase = base + 'tex/'; const get = async f => { const r = await fetch(base + f); if (!r.ok) throw new Error('Could not load ' + f); return r.json(); };
  await Promise.all([
    moves ||= get('anim.json').then(j => { Clips.data = new Int16Array(b64buf(j.b64)); Clips.meta = j.clips; Clips.stride = j.stride; }),
    ...ids.filter(id => !models[id]).map(async id => {
      const { meta, b64 } = await get(id + '.json'); const buf = b64buf(b64), parts = {};
      for (const [k, p] of Object.entries(meta.parts)) {
        const src = new Uint16Array(buf, p.P, p.v * 4), us = new Uint16Array(buf, p.U, p.v * 2), pos = new Float32Array(p.v * 3), uv = new Float32Array(p.v * 2); for (let i = 0; i < p.v; i++) { for (let j = 0; j < 3; j++) pos[i * 3 + j] = p.lo[j] + src[i * 4 + j] / 65535 * (p.hi[j] - p.lo[j]); for (let j = 0; j < 2; j++) uv[i * 2 + j] = p.ul[j] + us[i * 2 + j] / 65535 * (p.uh[j] - p.ul[j]); }
        const A = { p: new THREE.BufferAttribute(pos, 3), u: new THREE.BufferAttribute(uv, 2), n: new THREE.BufferAttribute(new Int8Array(buf, p.N, p.v * 4), 4, true), s: new THREE.BufferAttribute(new Uint8Array(buf, p.S, p.v * 4), 4), w: new THREE.BufferAttribute(new Uint8Array(buf, p.W, p.v * 4), 4, true) };
        const mk = lod => { const g = new THREE.BufferGeometry(); g.setAttribute('position', A.p); g.setAttribute('normal', A.n); g.setAttribute('uv', A.u); g.setAttribute('skinIndex', A.s); g.setAttribute('skinWeight', A.w); const T = p.v < 65536 ? Uint16Array : Uint32Array; g.setIndex(new THREE.BufferAttribute(new T(buf, lod ? p.I2 : p.I, lod ? p.i2 : p.i), 1)); g.boundingSphere = new THREE.Sphere(new V(0, .9, 0), 2.5); return g; };
        parts[k] = [mk(0), mk(1)];
      }
      models[id] = { meta, parts }; await tex('shoe').ready;
    })]);
}

const tp = new Pose(), tp2 = new Pose();
export class Human {
  // o: {who, kit:{a,b,n,num,name,style,shorts,shortsB,sock,sockTop,legs:'shorts'|'pants',arms:'tee'|'longtee',shoe,shoeB,puff}, lod}
  constructor(o = {}) {
    const id = CAST[o.who] ? o.who : 'arjun', c = CAST[id], mdl = models[id], k = { a: '#d8412b', b: '#ffffff', shorts: '#ffffff', ...o.kit }; this.cast = c; this.who = id; this.o = o;
    this.root = new THREE.Group(); this.fem = !!mdl.meta.f;
    this.bones = mdl.meta.bones.map(b => { const n = new THREE.Bone(); n.name = b.n; return n; });
    mdl.meta.bones.forEach((b, i) => { const p = b.p; if (p >= 0) { this.bones[p].add(this.bones[i]); const w = mdl.meta.bones[p].w; this.bones[i].position.set(b.w[0] - w[0], b.w[1] - w[1], b.w[2] - w[2]); } else { this.bones[i].position.set(...b.w); this.root.add(this.bones[i]); } });
    this.by = Object.fromEntries(this.bones.map(b => [b.name, b])); this.hip0 = mdl.meta.bones[0].w[1]; this.sh = mdl.meta.bones[7].w[0];
    this.skel = new THREE.Skeleton(this.bones, mdl.meta.bones.map(b => new THREE.Matrix4().makeTranslation(-b.w[0], -b.w[1], -b.w[2])));
    const lod = o.lod ? 1 : 0; this.mats = [];
    const add = (part, mat, shadow = true) => { const g = mdl.parts[part]; if (!g) return; const m = new THREE.SkinnedMesh(g[lod], mat); m.bindMode = 'attached'; m.bind(this.skel, new THREE.Matrix4()); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = true; m.boundingSphere = new THREE.Sphere(new V(0, .9, 0), 2.6); this.root.add(m); this.mats.push(mat); return m; };
    const arms = k.arms || 'tee', legs = k.legs || 'shorts'; this.wrist = mdl.meta.bones[9].w[0];
    this.skin = add('skin', skinMat({ ...c, sock: k.sock, sockTop: k.sockTop, band: k.band, wrist: this.wrist, long: arms === 'longtee', pants: legs === 'pants' }));
    const hd = this.by.Head, pin = (g, mat, sh = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = sh; m.receiveShadow = true; hd.add(m); this.mats.push(mat); return m; };
    mdl.head ||= [headGeo(c.face, 0), headGeo(c.face, 1)]; this.face = pin(mdl.head[lod], faceMat(c)); this.fu = this.face.material.userData.U; this.lod = lod; this.mood = [...MOODS.calm]; this.bt = 1 + Math.random() * 3; this.gz = { x: 0, y: 0, tx: 0, ty: 0, t: 0 };
    add(arms, clothMat({ a: k.a, b: k.b, n: k.n, num: k.num, name: k.name, style: k.style ?? 2, top: 1, sh: this.sh, puff: k.puff, rough: k.rough }));
    add(legs, clothMat({ a: k.shorts, b: k.shortsB || k.b, puff: k.puff ? .4 : 0, sh: this.sh }));
    add('shoes', shoeMat({ a: k.shoe, b: k.shoeB || k.a }));
    if (!o.noHair) this.hairMesh = pin(hairGeo(c.style, lod), hairMat(c, k.b === '#ffffff' || k.b === '#fff' ? k.a : k.b));
    this.scale = (o.scale || 1) * c.h * TALL; this.root.scale.setScalar(this.scale);
    this.pose = new Pose(); this.from = new Pose(); this.target = new Pose(); this.fade = 1; this.fadeT = .001;
    this.base = 'idle'; this.t = Math.random() * 5; this.phase = Math.random(); this.speed = 0; this.act = null; this.live = null; this.liveW = 0; this.curl = { L: .35, R: .35 }; this.ik = {}; this.lift = 0; this.look = null; this.ground = true; this.mirror = false;
  }
  add(o) { this.root.add(o); return this; }
  // hats keep some hair showing; full helmets hide it
  hat(kind) { if (!this.hairMesh) return this; if (kind === 'cap') this.hairMesh.geometry = hairGeo(this.cast.style, this.lod, true); else this.hairMesh.visible = false; return this; }
  express(dt) {
    const a = this.act?.name, b = this.base; const mood = this.feel || (a === 'happy' || a === 'elated' || b === 'happy' || b === 'elated' ? 'happy' : a === 'sad' || b === 'sad' ? 'sad' : a === 'fall' && this.act.t > .7 ? 'down' : a === 'hitHead' || a === 'hitBody' || a === 'fall' ? 'hurt' : a && !/idle|wave|catchthrow/.test(a) || this.speed > 5 ? 'effort' : /ready|guard|crouch|tuck|ski|hike/i.test(b) ? 'focus' : 'calm'), M = MOODS[mood], m = this.mood, k = 1 - Math.exp(-dt * 11); for (let i = 0; i < 5; i++) m[i] += (M[i] - m[i]) * k;
    this.bt -= dt; let bl = 0; if (this.bt < .16) { bl = Math.sin(clamp(1 - this.bt / .16) * Math.PI); if (this.bt < 0) this.bt = 1.6 + Math.random() * 3.6; } const lid = Math.max(m[4], bl); const g = this.gz; g.t -= dt; if (g.t < 0) { g.t = .7 + Math.random() * 2; g.tx = (Math.random() - .5) * .007; g.ty = (Math.random() - .5) * .003; } if (this.look) { g.tx *= .5; g.ty *= .5; } g.x += (g.tx - g.x) * Math.min(1, dt * 22); g.y += (g.ty - g.y) * Math.min(1, dt * 22);
    const U = this.fu; U.uE1.value.set(lid, lid, g.x, g.y); U.uE2.value.set(m[0], m[1], m[2], m[3]);
  }
  attach(obj, bone, x = 0, y = 0, z = 0) { obj.position.set(x, y, z); this.by[bone].add(obj); return obj; }
  crossfade(t = .18) { this.from.copy(this.pose); this.fade = 0; this.fadeT = t; }
  setBase(b, t = .22) { if (this.base === b) return; this.base = b; this.crossfade(t); }
  // Play a one-shot clip or move. o: {rate, from, to, fade, upper, mirror, hold, onHit, hitAt}
  play(name, o = {}) { this.crossfade(o.fade ?? .1); const mv = Moves[name]; const len = mv ? mv.len : clipLen(name); this.act = { name, mv: !!mv, t: o.from || 0, end: o.to || len, rate: o.rate || 1, upper: o.upper, mirror: o.mirror, hold: o.hold, onHit: o.onHit, hitAt: o.hitAt ?? mv?.hit ?? 1e9, done: o.onDone }; return this.act; }
  stop(t = .2) { if (this.act) { this.act = null; this.crossfade(t); } }
  sampleBase(out) {
    const b = this.base, sp = this.speed;
    if (b === 'loco' || b === 'readyLoco') {
      const w = clamp(sp / 1.3), j = clamp((sp - 1.6) / 1.6), r = clamp((sp - 3.6) / 2.2);
      if (b === 'readyLoco') sampleMove('ready', 0, out); else sampleClip('idle', this.t, out);
      if (sp > .05) {
        const len = n => Clips.meta[n].n / Clips.meta[n].fps, ph = this.phase, back = this.backpedal ? 1 - ph : ph;
        sampleClip('walk', back * len('walk'), tp); if (j > 0) tp.blend(sampleClip('jog', (back + .0) * len('jog'), tp2), j); if (r > 0) tp.blend(sampleClip('run', back * len('run'), tp2), r);
        out.blend(tp, w);
      }
    } else if (Moves[b]) { sampleMove(b, 0, out, this.mirror); const br = Math.sin(this.t * 2.1) * .5 + .5; out.p[1] -= .008 * br; out.rotate(I.Spine2, .02 * br, 0, 0); if (b === 'guard' || b === 'ready') { out.p[1] -= Math.abs(Math.sin(this.t * 5)) * .012; } }
    else sampleClip(b, this.t, out, this.mirror);
    return out;
  }
  // Stand in for the same athlete in the other player's view: same bones, same face.
  copy(s, flip = 1) { const p = s.root.position, r = s.root.rotation; this.root.position.set(p.x * flip, p.y, p.z * flip); this.root.rotation.order = r.order; this.root.rotation.set(r.x, r.y + (flip < 0 ? Math.PI : 0), r.z); this.puppet = s; }
  update(dt) {
    const S = this.puppet; if (S) { const A = this.bones, B = S.bones; for (let i = 0; i < A.length; i++) A[i].quaternion.copy(B[i].quaternion); A[0].position.copy(B[0].position); this.lift = S.lift; this.speed = S.speed; this.fu.uE1.value.copy(S.fu.uE1.value); this.fu.uE2.value.copy(S.fu.uE2.value); const a = this.act; if (a) { const t0 = a.t; a.t += dt * a.rate; if (a.onHit && t0 < a.hitAt && a.t >= a.hitAt) { const f = a.onHit; a.onHit = null; f(this); } if (a.t >= a.end) this.act = null; } return; }
    this.t += dt; const sp = this.speed;
    const stride = sp < 1.6 ? 1.35 : sp < 3.6 ? 2.3 : 3.6 + clamp((sp - 6) * .2, 0, 1); this.phase = (this.phase + dt * Math.max(sp, .0) / (stride * this.scale)) % 1;
    const T = this.sampleBase(this.target); const a = this.act;
    if (a) {
      const t0 = a.t; a.t += dt * a.rate; if (a.onHit && t0 < a.hitAt && a.t >= a.hitAt) { const f = a.onHit; a.onHit = null; f(this); }
      if (a.t >= a.end && !a.hold) { this.act = null; this.crossfade(.22); a.done?.(this); } else { const t = Math.min(a.t, a.end); a.mv ? sampleMove(a.name, t, tp2, a.mirror) : sampleClip(a.name, t, tp2, a.mirror); a.upper ? T.blend(tp2, 1, UPPER) : T.copy(tp2); }
    }
    if (this.live && this.liveW > 0) { if (this.live.full && !this.upperOnly) T.blend(this.live.pose, this.liveW); else T.blend(this.live.pose, this.liveW, UPPER); }
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeT); this.pose.copy(this.from).blend(T, ease(this.fade)); } else this.pose.copy(T);
    this.apply(dt); this.express(dt);
  }
  apply(dt = .016) {
    const P = this.pose, B = this.bones; for (let i = 0; i < N; i++) P.get(i, B[i].quaternion);
    B[0].position.set(P.p[0] * this.hip0 * (this.rootMotion ?? 0), P.p[1] * this.hip0, P.p[2] * this.hip0 * (this.rootMotion ?? 0));
    if (this.live && this.liveW > .5 || this.ground) { // keep the lowest foot planted
      this.root.updateMatrixWorld(true); const s = this.root.matrixWorld.elements[5] || 1, ry = this.root.matrixWorld.elements[13]; let lo = 9; for (const n of [16, 17, 20, 21]) { const e = B[n].matrixWorld.elements; lo = Math.min(lo, (e[13] - ry) / this.scale - (n === 17 || n === 21 ? .022 : .078)); }
      if (this.groundFree) lo = Math.min(lo, 0); const want = -lo; this.gy = this.gy === undefined ? want : this.gy + (want - this.gy) * (1 - Math.exp(-dt * 30)); B[0].position.y += this.gy;
    }
    B[0].position.y += this.lift / this.scale;
    // hands
    for (const s of ['Left', 'Right']) { const c = this.curl[s[0]], g = s === 'Left' ? -1 : 1; this.by[s + 'F1'].rotation.z = g * c * 1.35; this.by[s + 'F2'].rotation.z = g * c * 1.55; this.by[s + 'T1'].rotation.set(c * .3, g * -c * -.5, g * c * .5); }
    if (this.look) this.applyLook();
    for (const s of ['L', 'R']) { const k = this.ik[s]; if (k && k.w > 0) this.reach(s, k.p, k.w); }
  }
  applyLook() { const h = this.by.Head; this.root.updateMatrixWorld(true); h.getWorldPosition(v1); v2.copy(this.look).sub(v1).normalize(); h.parent.getWorldQuaternion(q1); v2.applyQuaternion(q1.invert()); const y = clamp(Math.atan2(v2.x, v2.z), -1, 1), x = clamp(-Math.asin(clamp(v2.y, -1, 1)), -.7, .7); q2.setFromEuler(e1.set(x, y, 0, 'YXZ')); h.quaternion.slerp(q2, .8); }
  // two-bone IK: wrist to world point
  reach(side, p, w) {
    const n = side === 'L' ? 'Left' : 'Right', a = this.by[n + 'Arm'], f = this.by[n + 'ForeArm'], h = this.by[n + 'Hand']; this.root.updateMatrixWorld(true);
    const A = a.getWorldPosition(new V()), E = f.getWorldPosition(new V()), H = h.getWorldPosition(new V()); const T = H.clone().lerp(p, w);
    const l1 = A.distanceTo(E), l2 = E.distanceTo(H), d = clamp(A.distanceTo(T), .05, (l1 + l2) * .999); const dir = T.clone().sub(A).normalize();
    const pole = E.clone().sub(A); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-5) pole.set(0, -1, 0); pole.normalize();
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), s = Math.sqrt(Math.max(0, 1 - c * c)); const E2 = A.clone().addScaledVector(dir, l1 * c).addScaledVector(pole, l1 * s); const T2 = A.clone().addScaledVector(dir, d);
    const turn = (bone, from, to) => { q1.setFromUnitVectors(from.normalize(), to.normalize()); bone.parent.getWorldQuaternion(q2); bone.getWorldQuaternion(q3); q3.premultiply(q1); bone.quaternion.copy(q2.invert().multiply(q3)); bone.updateMatrixWorld(true); };
    turn(a, E.clone().sub(A), E2.clone().sub(A)); f.getWorldPosition(E); h.getWorldPosition(H); turn(f, H.clone().sub(E), T2.sub(E));
  }
  pos(bone, out = new V()) { return this.by[bone].getWorldPosition(out); }
  hand(side, out = new V()) { const b = this.by[(side === 'L' ? 'Left' : 'Right') + 'Hand']; b.updateWorldMatrix(true, false); return out.set(side === 'L' ? .10 : -.10, -.026, 0).applyMatrix4(b.matrixWorld); }
  face(x, z) { this.root.rotation.y = Math.atan2(x - this.root.position.x, z - this.root.position.z); }
  turn(yaw, dt, k = 10) { let d = yaw - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.root.rotation.y += d * (1 - Math.exp(-dt * k)); }
  // walk toward a point; returns remaining distance
  goto(x, z, dt, max = 5, faceMove = true) { const p = this.root.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); const v = Math.min(max, d * 5); this.speed += (v - this.speed) * (1 - Math.exp(-dt * 12)); if (d > .01) { const s = Math.min(d, this.speed * dt); p.x += dx / d * s; p.z += dz / d * s; if (faceMove && d > .25) this.turn(Math.atan2(dx, dz), dt); } return d; }
  dispose() { this.root.removeFromParent(); this.mats.forEach(m => m.dispose()); this.skel.dispose(); }
}
