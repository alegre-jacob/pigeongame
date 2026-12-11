/**
 * 8 Ball physics. Units: the playfield is 100 wide x 200 tall (y down), ball radius 3.
 * Fixed 240 Hz substeps. Balls carry a 3-axis angular velocity so slide-then-roll,
 * draw/follow and side spin (english) all emerge from one friction model.
 */

export const TABLE_W = 100;
export const TABLE_H = 200;
export const BALL_R = 3;
/** Fixed substep. Max ball speed ~950 u/s => <1 unit per step, so no tunnelling. */
export const DT = 1 / 960;
/** Cue-ball speed at 100% power (units/s). 1 unit ~ 9.5 mm, so ~6 m/s: strong but controllable. */
export const VMAX = 650;
const VMIN = 25;
/** gravity in units/s^2 (9.81 m/s^2 / 9.5 mm). */
const G = 1033;
const MU_SLIDE = 0.2;
/** Rolling resistance: tuned so shots die out in a few seconds like a mobile pool game. */
const MU_ROLL = 0.02;
/** Rolling deceleration (units/s^2), constant. */
export const ROLL_DECEL = MU_ROLL * G;
const E_BALL = 0.98;
const E_RAIL = 0.78;
const MU_RAIL = 0.2;
/** Cushion nose sits 0.4R above the ball centre: contact lever arm is 0.917R. */
const NOSE_H = 0.4;
const LEVER = Math.sqrt(1 - NOSE_H * NOSE_H);

/** Power 0..1 -> cue-ball speed: fine control at the bottom, strong at the top. */
export const powerToSpeed = (p: number) => VMIN + (VMAX - VMIN) * Math.min(1, Math.max(0, p)) ** 1.25;
export const speedToPower = (v: number) => Math.min(1, Math.max(0, (v - VMIN) / (VMAX - VMIN))) ** (1 / 1.25);

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface Pocket {
  /** HOLE centre and radius (table units): a ball drops only when its centre is inside this circle. */
  x: number;
  y: number;
  r: number;
  corner: boolean;
  /** unit vector pointing out of the table through the pocket */
  ax: number;
  ay: number;
  /** mouth centre (midpoint of the jaw tips) */
  mx: number;
  my: number;
  /** jaw tips (where the angled cuts meet the hole circle) and rail ends (where the straight rubber stops) */
  tips: [number, number][];
  ends: [number, number][];
}

/** A straight stretch of rubber: face chain tip -> end -> end -> tip, plus the outward normal of the rail. */
export interface Rubber {
  chain: [number, number][];
  nx: number;
  ny: number;
}

/**
 * Boundary geometry shared by physics, rendering and table generation, in the classic mobile-pool layout:
 * round holes at the corners (centre 0.4R outside the felt corner, radius 2R) and on the rail line at the sides
 * (radius 1.8R). The rubber runs straight along each rail and ends in a short angled cut (45 degrees at the
 * corners, ~25 at the sides) that stops exactly on the hole circle. Every cushion is a line segment tested as a
 * capsule; a far outer box (never visible) closes the world.
 */
export const CUSHIONS: Seg[] = [];
export const POCKETS: Pocket[] = [];
export const RUBBER: Rubber[] = [];

const CORNER_OFF = 0.4 * BALL_R;
const CORNER_HOLE_R = 2 * BALL_R;
const CORNER_END = 8.0;
const SIDE_OFF = 0.3 * BALL_R;
const SIDE_HOLE_R = 1.8 * BALL_R;
const SIDE_END = 7.4;
const SIDE_ANGLE = (25 * Math.PI) / 180;
const seg = (ax: number, ay: number, bx: number, by: number) => CUSHIONS.push({ ax, ay, bx, by });

/** First point along E + s*d (s >= 0) on the circle (C, r); falls back to the closest approach. */
function onCircle(e: [number, number], d: [number, number], cx: number, cy: number, r: number): [number, number] {
  const fx = e[0] - cx;
  const fy = e[1] - cy;
  const b = fx * d[0] + fy * d[1];
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - c;
  const sPar = disc >= 0 ? -b - Math.sqrt(disc) : -b;
  const s2 = Math.max(0, sPar);
  return [e[0] + d[0] * s2, e[1] + d[1] * s2];
}

function addPocket(corner: boolean, cx: number, cy: number, r: number, e1: [number, number], d1: [number, number], e2: [number, number], d2: [number, number], ux: number, uy: number) {
  const t1 = onCircle(e1, d1, cx, cy, r);
  const t2 = onCircle(e2, d2, cx, cy, r);
  seg(e1[0], e1[1], t1[0], t1[1]);
  seg(e2[0], e2[1], t2[0], t2[1]);
  POCKETS.push({ x: cx, y: cy, r, corner, ax: ux, ay: uy, mx: (t1[0] + t2[0]) / 2, my: (t1[1] + t2[1]) / 2, tips: [t1, t2], ends: [e1, e2] });
}

// order: TL, TR, ML, MR, BL, BR
{
  const s2 = Math.SQRT1_2;
  const corner = (cx: number, cy: number) => {
    const ix = cx === 0 ? 1 : -1;
    const iy = cy === 0 ? 1 : -1;
    const d: [number, number] = [-ix * s2, -iy * s2];
    addPocket(
      true, cx - (ix * CORNER_OFF) / Math.SQRT2, cy - (iy * CORNER_OFF) / Math.SQRT2, CORNER_HOLE_R,
      [cx, cy + iy * CORNER_END], d, [cx + ix * CORNER_END, cy], d, d[0], d[1],
    );
  };
  const side = (cx: number) => {
    const ix = cx === 0 ? 1 : -1;
    const cy = TABLE_H / 2;
    addPocket(
      false, cx - ix * SIDE_OFF, cy, SIDE_HOLE_R,
      [cx, cy - SIDE_END], [-ix * Math.sin(SIDE_ANGLE), Math.cos(SIDE_ANGLE)],
      [cx, cy + SIDE_END], [-ix * Math.sin(SIDE_ANGLE), -Math.cos(SIDE_ANGLE)],
      -ix, 0,
    );
  };
  corner(0, 0);
  corner(TABLE_W, 0);
  side(0);
  side(TABLE_W);
  corner(0, TABLE_H);
  corner(TABLE_W, TABLE_H);
  const [tl, tr, ml, mr, bl, br] = POCKETS;
  const c = CORNER_END;
  const m = TABLE_H / 2;
  const rub = (a: Pocket, ai: number, b: Pocket, bi: number, nx: number, ny: number) => {
    const chain: [number, number][] = [a.tips[ai], a.ends[ai], b.ends[bi], b.tips[bi]];
    RUBBER.push({ chain, nx, ny });
    seg(a.ends[ai][0], a.ends[ai][1], b.ends[bi][0], b.ends[bi][1]);
  };
  // pocket.ends index: 0 = the end on the vertical rail (corners) / upper (sides); 1 = the end on the horizontal rail / lower
  rub(tl, 1, tr, 1, 0, -1);
  rub(bl, 1, br, 1, 0, 1);
  rub(tl, 0, ml, 0, -1, 0);
  rub(ml, 1, bl, 0, -1, 0);
  rub(tr, 0, mr, 0, 1, 0);
  rub(mr, 1, br, 0, 1, 0);
  void c;
  void m;
  // closure far behind the holes (never visible; a ball is always dropped long before it could reach it)
  seg(-10, -10, TABLE_W + 10, -10);
  seg(TABLE_W + 10, -10, TABLE_W + 10, TABLE_H + 10);
  seg(TABLE_W + 10, TABLE_H + 10, -10, TABLE_H + 10);
  seg(-10, TABLE_H + 10, -10, -10);
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** angular velocity (rad/s); contact slip = (vx - R*wy, vy + R*wx); z is the vertical axis (english) */
  wx: number;
  wy: number;
  wz: number;
  /** orientation quaternion, integrated from the angular velocity (used for rendering) */
  qw: number;
  qx: number;
  qy: number;
  qz: number;
  pocketed: boolean;
  pocket: number;
  mv: boolean;
}

export type PhysEvent =
  | { type: 'ball'; a: number; b: number; speed: number }
  | { type: 'rail'; id: number; speed: number }
  | { type: 'pocket'; id: number; pocket: number; x: number; y: number; vx: number; vy: number };

export interface ShotLog {
  firstContact: number | null;
  pocketed: { id: number; pocket: number }[];
  /** the player's draw/follow (-1..1), the shot direction, and whether the cue ball has had its first collision */
  spinY: number;
  dx: number;
  dy: number;
  cueHit: boolean;
}

export interface World {
  balls: Ball[];
  events: PhysEvent[];
  time: number;
  moving: boolean;
  /** fastest ball speed after the last step (u/s) */
  maxSpeed: number;
  shot: ShotLog;
}

export interface Spin {
  /** side spin, -1 (left) .. 1 (right) */
  x: number;
  /** -1 (draw / backspin) .. 1 (follow / topspin) */
  y: number;
}

function mkBall(id: number, x: number, y: number): Ball {
  // varied resting orientation so numbers/stripes are not all identical
  const yaw = id * 1.7 + 0.4;
  const tilt = 0.35 + (id % 3) * 0.12;
  const cz = Math.cos(yaw / 2);
  const sz = Math.sin(yaw / 2);
  const cx = Math.cos(tilt / 2);
  const sx = Math.sin(tilt / 2);
  // q = qz(yaw) * qx(tilt)
  return {
    id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0,
    qw: cz * cx, qx: cz * sx, qy: sz * sx, qz: sz * cx,
    pocketed: false, pocket: -1, mv: false,
  };
}

export function createWorld(cue: { x: number; y: number }, others: { id: number; x: number; y: number }[]): World {
  return {
    balls: [mkBall(0, cue.x, cue.y), ...others.map((o) => mkBall(o.id, o.x, o.y))],
    events: [],
    time: 0,
    moving: false,
    maxSpeed: 0,
    shot: { firstContact: null, pocketed: [], spinY: 0, dx: 0, dy: 0, cueHit: false },
  };
}

export const ballById = (w: World, id: number) => w.balls.find((b) => b.id === id);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Cue strike. Tip offset h = 0.6R*spin: omega = 5*v*h/(2R^2) = 1.5*spin*v/R.
 * Centre hit = no spin (slides, then rolls). spin.y ~ +0.67 is natural roll at impact.
 */
export function shoot(w: World, angle: number, power: number, spin: Spin = { x: 0, y: 0 }) {
  const cue = w.balls[0];
  const speed = powerToSpeed(Math.max(0.02, power));
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  cue.vx = dx * speed;
  cue.vy = dy * speed;
  const b = clamp(spin.y, -1, 1);
  const s = clamp(spin.x, -1, 1);
  const wa = 1.5 * b * (speed / BALL_R);
  cue.wx = -dy * wa;
  cue.wy = dx * wa;
  cue.wz = -s * 1.5 * (speed / BALL_R);
  w.shot = { firstContact: null, pocketed: [], spinY: b, dx, dy, cueHit: false };
  w.moving = true;
  w.maxSpeed = speed;
}

/** Translational + rotational kinetic energy of one ball (per unit mass). */
const keOf = (b: Ball) => 0.5 * (b.vx * b.vx + b.vy * b.vy) + 0.2 * BALL_R * BALL_R * (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);

/**
 * Anti-surprise rule: if the leftover spin would make friction speed the ball up at any point of the slide
 * (topspin/backspin left over from before the impact), drop it to plain rolling for the current velocity.
 * Spin that only slows the ball is kept. Only ever removes energy.
 */
function calmSpin(b: Ball) {
  const R = BALL_R;
  // slip u = v - (spin expressed as a velocity); friction pushes v along -u until u = 0 (v moves 2/7 of the way)
  const ux = b.vx - b.wy * R;
  const uy = b.vy + b.wx * R;
  const us = Math.hypot(ux, uy);
  if (us < 1e-9) return;
  // speed falls monotonically iff the ball is still moving along u at the end of the slide
  if ((b.vx * ux + b.vy * uy) / us - (2 / 7) * us < 0) {
    b.wx = -b.vy / R;
    b.wy = b.vx / R;
  }
}

function advance(b: Ball) {
  const R = BALL_R;
  const ux = b.vx - R * b.wy;
  const uy = b.vy + R * b.wx;
  const us = Math.hypot(ux, uy);
  const sp = Math.hypot(b.vx, b.vy);
  if (us > 1e-4) {
    // sliding: kinetic friction opposes the contact-point slip until it reaches zero
    const dec = 3.5 * MU_SLIDE * G * DT;
    const f = us > dec ? 1 : us / dec;
    const dx = ux / us;
    const dy = uy / us;
    const a = MU_SLIDE * G * DT * f;
    b.vx -= dx * a;
    b.vy -= dy * a;
    const k = (2.5 / R) * a;
    b.wx -= dy * k;
    b.wy += dx * k;
    b.mv = true;
  } else if (sp > 0) {
    // rolling without slipping: small constant rolling resistance
    if (sp <= 0.4) {
      b.vx = b.vy = b.wx = b.wy = 0;
      b.mv = false;
    } else {
      const s = (sp - ROLL_DECEL * DT) / sp;
      b.vx *= s;
      b.vy *= s;
      b.wx = -b.vy / R;
      b.wy = b.vx / R;
      b.mv = true;
    }
  } else b.mv = false;
  // vertical-axis spin decays slowly while the ball travels; once the ball has stopped,
  // spin on the spot dies out fast (well under a second) so the turn isn't held up by it
  if (b.wz !== 0) {
    const still = b.vx === 0 && b.vy === 0;
    const d = (still ? 30 : 3) * DT;
    const k = still ? 1 - 5 * DT : 1 - 0.25 * DT;
    b.wz = Math.abs(b.wz) <= d ? 0 : (b.wz - Math.sign(b.wz) * d) * k;
    if (b.wz !== 0) b.mv = true;
  }
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  // orientation: q += 0.5*dt*(0,w)*q
  const wx = b.wx;
  const wy = b.wy;
  const wz = b.wz;
  if (wx !== 0 || wy !== 0 || wz !== 0) {
    const h = 0.5 * DT;
    const { qw, qx, qy, qz } = b;
    let nw = qw + h * (-wx * qx - wy * qy - wz * qz);
    let nx = qx + h * (wx * qw + wy * qz - wz * qy);
    let ny = qy + h * (wy * qw + wz * qx - wx * qz);
    let nz = qz + h * (wz * qw + wx * qy - wy * qx);
    const n = 1 / Math.sqrt(nw * nw + nx * nx + ny * ny + nz * nz);
    nw *= n;
    nx *= n;
    ny *= n;
    nz *= n;
    b.qw = nw;
    b.qx = nx;
    b.qy = ny;
    b.qz = nz;
  }
}

/**
 * Cushion impulse. (nx,ny) is the unit normal pointing into the table. The nose contacts the ball 0.4R above
 * its centre, which exactly preserves natural roll; friction at the nose acts on the tangential velocity and
 * the vertical-axis spin (english). Energy can never increase (clamped).
 */
function cushion(w: World, b: Ball, nx: number, ny: number) {
  const R = BALL_R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  const k0 = keOf(b);
  const e = -vn < 8 ? 0.2 : E_RAIL;
  const J = -(1 + e) * vn;
  const vt = -b.vx * ny + b.vy * nx;
  const slip = vt - LEVER * R * b.wz;
  const dvt = -Math.sign(slip) * Math.min(MU_RAIL * J, Math.abs(slip) / 3.1);
  const dvx = J * nx - dvt * ny;
  const dvy = J * ny + dvt * nx;
  b.vx += dvx;
  b.vy += dvy;
  b.wx += -dvy / R;
  b.wy += dvx / R;
  b.wz -= (2.5 * LEVER * dvt) / R;
  calmSpin(b);
  const k1 = keOf(b);
  if (k1 > k0) {
    const s = Math.sqrt(k0 / k1);
    b.vx *= s;
    b.vy *= s;
    b.wx *= s;
    b.wy *= s;
    b.wz *= s;
  }
  w.events.push({ type: 'rail', id: b.id, speed: -vn });
}

/** Times the last-resort containment clamp fired (must stay 0; asserted in tests). */
export const guard = { clamps: 0 };

/** Capsule test against every cushion segment: push out to exactly R along (P-Q) and bounce if approaching. */
function walls(w: World, b: Ball) {
  const R = BALL_R;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of CUSHIONS) {
      if (b.x < Math.min(s.ax, s.bx) - R || b.x > Math.max(s.ax, s.bx) + R || b.y < Math.min(s.ay, s.by) - R || b.y > Math.max(s.ay, s.by) + R) continue;
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const l2 = dx * dx + dy * dy;
      let t = ((b.x - s.ax) * dx + (b.y - s.ay) * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = s.ax + dx * t;
      const qy = s.ay + dy * t;
      const ex = b.x - qx;
      const ey = b.y - qy;
      const d2 = ex * ex + ey * ey;
      if (d2 >= R * R || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const nx = ex / d;
      const ny = ey / d;
      b.x = qx + nx * R;
      b.y = qy + ny * R;
      cushion(w, b, nx, ny);
    }
  }
  // last resort: the closed cavities make this unreachable
  if (b.x < -12 || b.x > TABLE_W + 12 || b.y < -12 || b.y > TABLE_H + 12) {
    guard.clamps++;
    b.x = Math.min(TABLE_W - R, Math.max(R, b.x));
    b.y = Math.min(TABLE_H - R, Math.max(R, b.y));
    b.vx = b.vy = 0;
  }
}

/** A ball drops only when its centre is over a hole. No capture radius on the felt, no attraction. */
function pocketCheck(w: World, b: Ball) {
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i];
    if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
      w.events.push({ type: 'pocket', id: b.id, pocket: i, x: b.x, y: b.y, vx: b.vx, vy: b.vy });
      b.pocketed = true;
      b.pocket = i;
      b.vx = b.vy = b.wx = b.wy = b.wz = 0;
      w.shot.pocketed.push({ id: b.id, pocket: i });
      return;
    }
  }
}

/** Equal-mass, nearly elastic impulse along the line of centres; tangential velocity is untouched. */
function collide(w: World, a: Ball, b: Ball) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = 2 * BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (vn <= 0) return;
  const e0 = keOf(a) + keOf(b);
  const cueIn = a.id === 0 ? Math.hypot(a.vx, a.vy) : b.id === 0 ? Math.hypot(b.vx, b.vy) : 0;
  const j = ((1 + E_BALL) / 2) * vn;
  a.vx -= j * nx;
  a.vy -= j * ny;
  b.vx += j * nx;
  b.vy += j * ny;
  // no leftover topspin may push a ball faster after the hit
  calmSpin(a);
  calmSpin(b);
  // the cue ball's first hit: the player's draw/follow becomes a deliberate extra spin along the shot line
  if (!w.shot.cueHit && (a.id === 0 || b.id === 0)) {
    w.shot.cueHit = true;
    const cue = a.id === 0 ? a : b;
    const extra = (1.5 * w.shot.spinY * cueIn) / BALL_R;
    if (extra !== 0) {
      const wx0 = cue.wx;
      const wy0 = cue.wy;
      let f = 1;
      for (let k = 0; k < 8; k++) {
        cue.wx = wx0 - w.shot.dy * extra * f;
        cue.wy = wy0 + w.shot.dx * extra * f;
        if (keOf(a) + keOf(b) <= e0 * (1 + 1e-9)) break;
        f *= 0.5;
        if (k === 7) {
          cue.wx = wx0;
          cue.wy = wy0;
        }
      }
    }
  }
  a.mv = b.mv = true;
  if (w.shot.firstContact === null) {
    if (a.id === 0) w.shot.firstContact = b.id;
    else if (b.id === 0) w.shot.firstContact = a.id;
  }
  w.events.push({ type: 'ball', a: a.id, b: b.id, speed: vn });
}

export function stepWorld(w: World) {
  w.time += DT;
  const bs = w.balls;
  for (const b of bs) if (!b.pocketed) advance(b);
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i];
    if (a.pocketed) continue;
    for (let j = i + 1; j < bs.length; j++) {
      const c = bs[j];
      if (c.pocketed || (!a.mv && !c.mv)) continue;
      if (Math.abs(a.x - c.x) > 2 * BALL_R || Math.abs(a.y - c.y) > 2 * BALL_R) continue;
      collide(w, a, c);
    }
  }
  let moving = false;
  let maxSp = 0;
  for (const b of bs) {
    if (b.pocketed) continue;
    walls(w, b);
    pocketCheck(w, b);
    if (b.pocketed) continue;
    if (b.mv) moving = true;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > maxSp) maxSp = sp;
  }
  w.moving = moving;
  w.maxSpeed = maxSp;
}

/** Step until everything stops (or maxSeconds). Returns simulated seconds. */
export function settle(w: World, maxSeconds = 60): number {
  const t0 = w.time;
  while (w.moving && w.time - t0 < maxSeconds) stepWorld(w);
  w.events.length = 0;
  return w.time - t0;
}

/** Total kinetic energy (translation + rotation), used by tests. */
export function kinetic(w: World): number {
  let e = 0;
  for (const b of w.balls) if (!b.pocketed) e += keOf(b);
  return e;
}
