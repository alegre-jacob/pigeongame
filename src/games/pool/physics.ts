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
const E_JAW = 0.5;
export const JAW_R = 1.2;
/** Cushion nose sits 0.4R above the ball centre: contact lever arm is 0.917R. */
const NOSE_H = 0.4;
const LEVER = Math.sqrt(1 - NOSE_H * NOSE_H);
/** Rail ends: distance from a corner / from the side-pocket centre. */
export const CORNER_GAP = 10;
export const SIDE_GAP = 8;

/** Power 0..1 -> cue-ball speed: fine control at the bottom, strong at the top. */
export const powerToSpeed = (p: number) => VMIN + (VMAX - VMIN) * Math.min(1, Math.max(0, p)) ** 1.25;
export const speedToPower = (v: number) => Math.min(1, Math.max(0, (v - VMIN) / (VMAX - VMIN))) ** (1 / 1.25);

export interface Pocket {
  x: number;
  y: number;
  /** capture radius (ball centre inside this = pocketed) */
  r: number;
  corner: boolean;
  /** unit vector pointing out of the table through the pocket mouth */
  ax: number;
  ay: number;
}

const s2 = Math.SQRT1_2;
export const POCKETS: Pocket[] = [
  { x: 0, y: 0, r: 7.5, corner: true, ax: -s2, ay: -s2 },
  { x: TABLE_W, y: 0, r: 7.5, corner: true, ax: s2, ay: -s2 },
  { x: 0, y: TABLE_H / 2, r: 6.2, corner: false, ax: -1, ay: 0 },
  { x: TABLE_W, y: TABLE_H / 2, r: 6.2, corner: false, ax: 1, ay: 0 },
  { x: 0, y: TABLE_H, r: 7.5, corner: true, ax: -s2, ay: s2 },
  { x: TABLE_W, y: TABLE_H, r: 7.5, corner: true, ax: s2, ay: s2 },
];

/** Rail tips that frame each pocket mouth (small static circles). */
export const JAWS: [number, number][] = [];
for (const px of [0, TABLE_W]) {
  const dx = px === 0 ? 1 : -1;
  for (const py of [0, TABLE_H]) {
    const dy = py === 0 ? 1 : -1;
    JAWS.push([px, py + dy * CORNER_GAP], [px + dx * CORNER_GAP, py]);
  }
  JAWS.push([px, TABLE_H / 2 - SIDE_GAP], [px, TABLE_H / 2 + SIDE_GAP]);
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
  | { type: 'pocket'; id: number; pocket: number };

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
  if (us > 0.25) {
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

const inSideSeg = (y: number) => (y >= CORNER_GAP && y <= TABLE_H / 2 - SIDE_GAP) || (y >= TABLE_H / 2 + SIDE_GAP && y <= TABLE_H - CORNER_GAP);
const inEndSeg = (x: number) => x >= CORNER_GAP && x <= TABLE_W - CORNER_GAP;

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

function walls(w: World, b: Ball) {
  const R = BALL_R;
  if (b.x < R && inSideSeg(b.y)) {
    b.x = R;
    cushion(w, b, 1, 0);
  } else if (b.x > TABLE_W - R && inSideSeg(b.y)) {
    b.x = TABLE_W - R;
    cushion(w, b, -1, 0);
  }
  if (b.y < R && inEndSeg(b.x)) {
    b.y = R;
    cushion(w, b, 0, 1);
  } else if (b.y > TABLE_H - R && inEndSeg(b.x)) {
    b.y = TABLE_H - R;
    cushion(w, b, 0, -1);
  }
  for (const [jx, jy] of JAWS) {
    const dx = b.x - jx;
    const dy = b.y - jy;
    const d = Math.hypot(dx, dy);
    const min = R + JAW_R;
    if (d < min && d > 1e-6) {
      const nx = dx / d;
      const ny = dy / d;
      b.x = jx + nx * min;
      b.y = jy + ny * min;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const k0 = keOf(b);
        const dv = -(1 + E_JAW) * vn;
        b.vx += dv * nx;
        b.vy += dv * ny;
        b.wx += (-dv * ny) / R;
        b.wy += (dv * nx) / R;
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
    }
  }
}

function pocketCheck(w: World, b: Ball) {
  let hit = -1;
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i];
    if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
      hit = i;
      break;
    }
  }
  if (hit < 0 && (b.x < 0 || b.x > TABLE_W || b.y < 0 || b.y > TABLE_H)) {
    // slipped through a rail gap: nearest pocket takes it
    let bd = Infinity;
    for (let i = 0; i < POCKETS.length; i++) {
      const d = Math.hypot(b.x - POCKETS[i].x, b.y - POCKETS[i].y);
      if (d < bd) {
        bd = d;
        hit = i;
      }
    }
  }
  if (hit >= 0) {
    b.pocketed = true;
    b.pocket = hit;
    b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    w.shot.pocketed.push({ id: b.id, pocket: hit });
    w.events.push({ type: 'pocket', id: b.id, pocket: hit });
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
