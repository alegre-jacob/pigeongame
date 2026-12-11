/**
 * 8 Ball physics. Units: the playfield is 100 wide x 200 tall (y down), ball radius 3.
 * Fixed 240 Hz substeps. Balls carry a 3-axis angular velocity so slide-then-roll,
 * draw/follow and side spin (english) all emerge from one friction model.
 */

export const TABLE_W = 100;
export const TABLE_H = 200;
export const BALL_R = 3;
export const DT = 1 / 240;
/** Cue-ball speed at 100% power (units/s). */
export const VMAX = 330;
/** Rolling deceleration (units/s^2). */
export const ROLL_DECEL = 45;
const G = 772;
const MU_SLIDE = 0.2;
const E_BALL = 0.95;
const E_RAIL = 0.76;
const MU_RAIL = 0.4;
const E_JAW = 0.5;
export const JAW_R = 1.2;
/** Rail ends: distance from a corner / from the side-pocket centre. */
export const CORNER_GAP = 10;
export const SIDE_GAP = 8;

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
  wx: number;
  wy: number;
  wz: number;
  pocketed: boolean;
  pocket: number;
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
  shot: ShotLog;
}

export interface Spin {
  /** side spin, -1 (left) .. 1 (right) */
  x: number;
  /** -1 (draw / backspin) .. 1 (follow / topspin) */
  y: number;
}

export function createWorld(cue: { x: number; y: number }, others: { id: number; x: number; y: number }[]): World {
  const mk = (id: number, x: number, y: number): Ball => ({ id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, pocketed: false, pocket: -1 });
  return {
    balls: [mk(0, cue.x, cue.y), ...others.map((o) => mk(o.id, o.x, o.y))],
    events: [],
    time: 0,
    moving: false,
    shot: { firstContact: null, pocketed: [] },
  };
}

export const ballById = (w: World, id: number) => w.balls.find((b) => b.id === id);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function shoot(w: World, angle: number, power: number, spin: Spin = { x: 0, y: 0 }) {
  const cue = w.balls[0];
  const speed = VMAX * clamp(power, 0.03, 1);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  cue.vx = dx * speed;
  cue.vy = dy * speed;
  const b = clamp(spin.y, -1, 1);
  const s = clamp(spin.x, -1, 1);
  const wa = (speed / BALL_R) * (b >= 0 ? 1 + 1.2 * b : 1 + 2.4 * b);
  cue.wx = -dy * wa;
  cue.wy = dx * wa;
  cue.wz = -s * 1.2 * (speed / BALL_R);
  w.shot = { firstContact: null, pocketed: [] };
  w.moving = true;
}

function advance(b: Ball) {
  const R = BALL_R;
  const ux = b.vx - R * b.wy;
  const uy = b.vy + R * b.wx;
  const us = Math.hypot(ux, uy);
  const sp = Math.hypot(b.vx, b.vy);
  if (us > 0.4) {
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
  } else if (sp > 0) {
    if (sp <= ROLL_DECEL * DT + 0.6) {
      b.vx = b.vy = b.wx = b.wy = 0;
    } else {
      const s = (sp - ROLL_DECEL * DT) / sp;
      b.vx *= s;
      b.vy *= s;
      b.wx = -b.vy / R;
      b.wy = b.vx / R;
    }
  }
  b.wz *= 1 - 1.2 * DT;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
}

const inSideSeg = (y: number) => (y >= CORNER_GAP && y <= TABLE_H / 2 - SIDE_GAP) || (y >= TABLE_H / 2 + SIDE_GAP && y <= TABLE_H - CORNER_GAP);
const inEndSeg = (x: number) => x >= CORNER_GAP && x <= TABLE_W - CORNER_GAP;

/** Bounce off a rail. axis: which velocity component is the normal; sign: wall normal (into table); sig: english sign. */
function railBounce(w: World, b: Ball, axis: 'x' | 'y', sign: number, sig: number) {
  const R = BALL_R;
  if (axis === 'x') {
    const vn = b.vx * sign;
    if (vn >= 0) return;
    const ux = b.vx - R * b.wy;
    const slip = b.vy + sig * R * b.wz;
    const jn = -(1 + E_RAIL) * vn;
    b.vx = -E_RAIL * b.vx;
    const dvt = -Math.sign(slip) * Math.min(MU_RAIL * jn, Math.abs(slip) / 3.5);
    b.vy += dvt;
    b.wz += sig * (2.5 / R) * dvt;
    b.wy = (b.vx + E_RAIL * ux) / R;
    w.events.push({ type: 'rail', id: b.id, speed: -vn });
  } else {
    const vn = b.vy * sign;
    if (vn >= 0) return;
    const uy = b.vy + R * b.wx;
    const slip = b.vx + sig * R * b.wz;
    const jn = -(1 + E_RAIL) * vn;
    b.vy = -E_RAIL * b.vy;
    const dvt = -Math.sign(slip) * Math.min(MU_RAIL * jn, Math.abs(slip) / 3.5);
    b.vx += dvt;
    b.wz += sig * (2.5 / R) * dvt;
    b.wx = (-E_RAIL * uy - b.vy) / R;
    w.events.push({ type: 'rail', id: b.id, speed: -vn });
  }
}

function walls(w: World, b: Ball) {
  const R = BALL_R;
  if (b.x < R && inSideSeg(b.y)) {
    b.x = R;
    railBounce(w, b, 'x', 1, -1);
  } else if (b.x > TABLE_W - R && inSideSeg(b.y)) {
    b.x = TABLE_W - R;
    railBounce(w, b, 'x', -1, 1);
  }
  if (b.y < R && inEndSeg(b.x)) {
    b.y = R;
    railBounce(w, b, 'y', 1, 1);
  } else if (b.y > TABLE_H - R && inEndSeg(b.x)) {
    b.y = TABLE_H - R;
    railBounce(w, b, 'y', -1, -1);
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
        b.vx -= (1 + E_JAW) * vn * nx;
        b.vy -= (1 + E_JAW) * vn * ny;
        const s = Math.hypot(b.vx, b.vy);
        if (s > 1) {
          // keep rolling state consistent after the jaw kick
          b.wx = -b.vy / R;
          b.wy = b.vx / R;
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
  for (let it = 0; it < 2; it++) {
    for (let i = 0; i < bs.length; i++) {
      if (bs[i].pocketed) continue;
      for (let j = i + 1; j < bs.length; j++) {
        if (bs[j].pocketed) continue;
        collide(w, bs[i], bs[j]);
      }
    }
  }
  let moving = false;
  for (const b of bs) {
    if (b.pocketed) continue;
    walls(w, b);
    pocketCheck(w, b);
    if (!b.pocketed && (b.vx !== 0 || b.vy !== 0 || Math.hypot(b.vx - BALL_R * b.wy, b.vy + BALL_R * b.wx) > 0.4)) moving = true;
  }
  w.moving = moving;
}

/** Step until everything stops (or maxSeconds). Returns simulated seconds. */
export function settle(w: World, maxSeconds = 40): number {
  const t0 = w.time;
  while (w.moving && w.time - t0 < maxSeconds) stepWorld(w);
  w.events.length = 0;
  return w.time - t0;
}

/** Total kinetic energy proxy (translational), used by tests. */
export function kinetic(w: World): number {
  let e = 0;
  for (const b of w.balls) if (!b.pocketed) e += 0.5 * (b.vx * b.vx + b.vy * b.vy);
  return e;
}
