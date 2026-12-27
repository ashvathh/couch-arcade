// A real tennis ball: 57.7 g, 6.7 cm, with drag, spin lift and a bounce that
// depends on spin, pace and surface. x across, y up, z along the court, net at 0.

const COURT = { L: 11.885, W: 4.115, SL: 6.4, POST: 5.03, NET: 0.914, NETPOST: 1.07 };
const RAD = 0.0335, GRAV = 9.81, DRAG = 0.0198, LIFT = 0.0362, SHELL = 0.55;

const netHeight = x => COURT.NET + (COURT.NETPOST - COURT.NET) * Math.min(1, Math.abs(x) / COURT.POST);

const newBall = () => ({ x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, n: 0, cord: false, rot: 0 });

// One small step of flight. Returns 'bounce', 'net', 'cord' or ''.
function fly(b, dt, s) {
  const v = Math.hypot(b.vx, b.vy, b.vz), w = Math.hypot(b.wx, b.wy, b.wz);
  let ax = -DRAG * v * b.vx, ay = -GRAV - DRAG * v * b.vy, az = -DRAG * v * b.vz;
  if (w > 1 && v > 0.5) {
    const k = LIFT * v / (2 + v / (RAD * w)) / w;
    ax += k * (b.wy * b.vz - b.wz * b.vy);
    ay += k * (b.wz * b.vx - b.wx * b.vz);
    az += k * (b.wx * b.vy - b.wy * b.vx);
  }
  const z0 = b.z, y0 = b.y, x0 = b.x;
  b.x += (b.vx + ax * dt / 2) * dt; b.y += (b.vy + ay * dt / 2) * dt; b.z += (b.vz + az * dt / 2) * dt;
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  let ev = '';
  if (z0 * b.z <= 0 && z0 !== b.z) {
    const f = z0 / (z0 - b.z), y = lerp(y0, b.y, f), x = lerp(x0, b.x, f), h = netHeight(x);
    if (Math.abs(x) < COURT.POST + 0.1 && y < h + RAD) {
      const over = y - h;
      if (over > -0.035) {
        // Clips the tape: loses pace, hops up.
        b.vx *= 0.62; b.vz *= 0.5; b.vy = 1.5 + over * 14; b.y = h + RAD + 0.01;
        b.wx *= 0.3; b.wy *= 0.3; b.wz *= 0.3;
        ev = 'cord';
      } else {
        b.z = Math.sign(z0) * 0.05; b.x = x;
        b.vz *= -0.07; b.vx *= 0.15; b.vy *= 0.2;
        b.wx = b.wy = b.wz = 0;
        ev = 'net';
      }
      b.cord = true;
    }
  }
  if (b.y < RAD && b.vy < 0) {
    b.y = RAD;
    const e = clamp(s.e + 0.03 - 0.006 * -b.vy, 0.4, 0.9);
    // Speed of the bottom of the ball over the court, spin included.
    const cx = b.vx + b.wz * RAD, cz = b.vz - b.wx * RAD, c = Math.hypot(cx, cz);
    if (c > 1e-4) {
      const j = Math.min(s.mu * (1 + e) * -b.vy, c / (1 + 1 / SHELL)), jx = -cx / c * j, jz = -cz / c * j;
      b.vx += jx; b.vz += jz;
      b.wx -= jz / (SHELL * RAD); b.wz += jx / (SHELL * RAD);
    }
    b.wy *= 0.7;
    b.vy *= -e;
    if (b.vy < 0.35) b.vy = 0;
    b.n++;
    ev = 'bounce';
  }
  return ev;
}

// Look ahead: where the ball will be, every 1/60 s, until its second or third bounce.
function foresee(ball, surf, t0) {
  const b = { ...ball, n: 0 }, path = [];
  let bounce = null;
  for (let i = 0; i < 300; i++) {
    path.push({ t: t0 + i / 60, x: b.x, y: b.y, z: b.z, n: b.n, v: Math.hypot(b.vx, b.vz) });
    for (let k = 0; k < 4; k++) if (fly(b, 1 / 240, surf) === 'bounce' && !bounce) bounce = { x: b.x, z: b.z, t: t0 + (i + (k + 1) / 4) / 60 };
    if (b.n >= 2 || Math.abs(b.z) > 19 || Math.abs(b.x) > 12) break;
  }
  return { path, bounce };
}

// Find the swing that lands the ball on a chosen spot: the fastest flight that is
// no quicker than `speed` and clears the net by `clear`.
const NOSURF = { e: 0.7, mu: 0.5 };
// `dip` > 0 pulls a good shot down so it meets the net that far below the tape.
function solve(from, tx, tz, speed, clear, top, side, dip) {
  const L = Math.hypot(tx - from.x, tz - from.z), dx = (tx - from.x) / L, dz = (tz - from.z) / L;
  // top: forward roll. side: spin about the vertical, curving the ball to the hitter's left.
  const spin = { wx: dz * top, wy: side, wz: -dx * top };
  const attempt = vy => {
    let T = (vy + Math.sqrt(vy * vy + 2 * GRAV * Math.max(0.01, from.y - RAD))) / GRAV;
    let vx = (tx - from.x) / T * 1.12, vz = (tz - from.z) / T * 1.12, net = 9;
    for (let i = 0; i < 7; i++) {
      const b = { ...newBall(), x: from.x, y: from.y, z: from.z, vx, vy, vz, ...spin };
      const h = 1 / 120;
      let t = 0;
      net = 9;
      while (t < 4.5) {
        const v = Math.hypot(b.vx, b.vy, b.vz), w = Math.abs(top) + Math.abs(side) + 1e-6, W = Math.hypot(top, side) + 1e-6;
        const k = w > 1 ? LIFT * v / (2 + v / (RAD * W)) / W : 0;
        const ax = -DRAG * v * b.vx + k * (b.wy * b.vz - b.wz * b.vy), ay = -GRAV - DRAG * v * b.vy + k * (b.wz * b.vx - b.wx * b.vz), az = -DRAG * v * b.vz + k * (b.wx * b.vy - b.wy * b.vx);
        const z0 = b.z, y0 = b.y, x0 = b.x;
        b.x += (b.vx + ax * h / 2) * h; b.y += (b.vy + ay * h / 2) * h; b.z += (b.vz + az * h / 2) * h;
        b.vx += ax * h; b.vy += ay * h; b.vz += az * h;
        t += h;
        if (z0 * b.z <= 0) { const f = z0 / (z0 - b.z); net = lerp(y0, b.y, f) - netHeight(lerp(x0, b.x, f)) - RAD; }
        if (b.y < RAD && b.vy < 0) { const f = (y0 - RAD) / (y0 - b.y); b.x = lerp(x0, b.x, f); b.z = lerp(z0, b.z, f); break; }
      }
      const ex = tx - b.x, ez = tz - b.z;
      vx += ex / t; vz += ez / t;
      if (Math.hypot(vx, vz) > 130) return null;
      if (Math.abs(ex) + Math.abs(ez) < 0.02) break;
    }
    return { vx, vy, vz, net, v: Math.hypot(vx, vy, vz) };
  };
  let lo = -14, hi = 16, best = null;
  for (let i = 0; i < 11; i++) {
    const m = (lo + hi) / 2, a = attempt(m);
    if (a && a.v <= speed && a.net >= clear) { best = a; hi = m; } else lo = m;
  }
  best = best || attempt(9);
  if (dip > 0) best.vy -= (best.net + dip) / (Math.abs(from.z / best.vz) + 0.02);
  return { vx: best.vx, vy: best.vy, vz: best.vz, ...spin };
}
