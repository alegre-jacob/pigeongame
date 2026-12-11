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
  /** unit vector pointing out of the table through the mouth */
  ax: number;
  ay: number;
  /** mouth centre and the two jaw tips (the mouth width is the distance between the tips) */
  mx: number;
  my: number;
  tips: [number, number][];
  /** outline of the dark cavity behind the rail ends: rail end, tip, back, back, tip, rail end */
  cavity: [number, number][];
}

/**
 * Boundary geometry, shared by physics, rendering and table generation. Every cushion is a line segment
 * (the ball tests as a capsule against them): long rails between mouths, short jaw facings that run from each
 * rail end out to the jaw tip, and closed back walls behind each mouth so nothing can ever leave the table.
 */
export const CUSHIONS: Seg[] = [];
export const POCKETS: Pocket[] = [];

const CORNER_A0 = 9.4; // rail end -> corner: mouth = A0*sqrt2 = 13.3 = 2.2 ball diameters
const CORNER_T = 3.6; // jaw runs 45deg out past the rail line by this much
const SIDE_HW = 6.9; // mouth = 13.8 = 2.3 ball diameters
const SIDE_S0 = 9.2; // rail end distance from the side-pocket centre line
const SIDE_TS = 1.2; // jaw angles slightly outward
const HOLE_R = 3.6;
const HOLE_D = 3.6; // hole centre sits this far beyond the mouth line (hole edge touches the mouth)
const CAVITY_D = 6.5;
const seg = (ax: number, ay: number, bx: number, by: number) => CUSHIONS.push({ ax, ay, bx, by });

function addPocket(corner: boolean, e1: [number, number], t1: [number, number], e2: [number, number], t2: [number, number], ux: number, uy: number) {
  const b1: [number, number] = [t1[0] + ux * CAVITY_D, t1[1] + uy * CAVITY_D];
  const b2: [number, number] = [t2[0] + ux * CAVITY_D, t2[1] + uy * CAVITY_D];
  seg(e1[0], e1[1], t1[0], t1[1]);
  seg(e2[0], e2[1], t2[0], t2[1]);
  seg(t1[0], t1[1], b1[0], b1[1]);
  seg(t2[0], t2[1], b2[0], b2[1]);
  seg(b1[0], b1[1], b2[0], b2[1]);
  const mx = (t1[0] + t2[0]) / 2;
  const my = (t1[1] + t2[1]) / 2;
  POCKETS.push({
    x: mx + ux * HOLE_D, y: my + uy * HOLE_D, r: HOLE_R, corner, ax: ux, ay: uy, mx, my,
    tips: [t1, t2], cavity: [e1, t1, b1, b2, t2, e2],
  });
}

// order: TL, TR, ML, MR, BL, BR
{
  const s2 = Math.SQRT1_2;
  const corner = (cx: number, cy: number) => {
    const ix = cx === 0 ? 1 : -1;
    const iy = cy === 0 ? 1 : -1;
    addPocket(
      true,
      [cx, cy + iy * CORNER_A0], [cx - ix * CORNER_T, cy + iy * (CORNER_A0 - CORNER_T)],
      [cx + ix * CORNER_A0, cy], [cx + ix * (CORNER_A0 - CORNER_T), cy - iy * CORNER_T],
      -ix * s2, -iy * s2,
    );
  };
  const side = (cx: number) => {
    const ix = cx === 0 ? 1 : -1;
    const cy = TABLE_H / 2;
    addPocket(
      false,
      [cx, cy - SIDE_S0], [cx - ix * SIDE_TS, cy - SIDE_HW],
      [cx, cy + SIDE_S0], [cx - ix * SIDE_TS, cy + SIDE_HW],
      -ix, 0,
    );
  };
  corner(0, 0);
  corner(TABLE_W, 0);
  side(0);
  side(TABLE_W);
  corner(0, TABLE_H);
  corner(TABLE_W, TABLE_H);
  const c = CORNER_A0;
  const m = TABLE_H / 2;
  // long rails between the mouths
  seg(c, 0, TABLE_W - c, 0);
  seg(c, TABLE_H, TABLE_W - c, TABLE_H);
  for (const x of [0, TABLE_W]) {
    seg(x, c, x, m - SIDE_S0);
    seg(x, m + SIDE_S0, x, TABLE_H - c);
  }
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
    shot: { firstContact: null, pocketed: [] },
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
  w.shot = { firstContact: null, pocketed: [] };
  w.moving = true;
  w.maxSpeed = speed;
}

/** Translational + rotational kinetic energy of one ball (per unit mass). */
const keOf = (b: Ball) => 0.5 * (b.vx * b.vx + b.vy * b.vy) + 0.2 * BALL_R * BALL_R * (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);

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
  // vertical-axis spin decays slowly on its own
  if (b.wz !== 0) {
    const d = 3 * DT;
    b.wz = Math.abs(b.wz) <= d ? 0 : (b.wz - Math.sign(b.wz) * d) * (1 - 0.25 * DT);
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
  const j = ((1 + E_BALL) / 2) * vn;
  a.vx -= j * nx;
  a.vy -= j * ny;
  b.vx += j * nx;
  b.vy += j * ny;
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
