/** Deterministic fixed-step mini golf physics. No DOM access: safe to run in tests. */
import type { Hole, Mover, Rect, Vec } from './holes';

export const DT = 1 / 240;
export const BALL_R = 6;
/** Collision radius (half thickness) of thin stick walls, the slider, and the course border/solids. */
export const STICK_R = 3;
export const SLIDE_R = 2;
export const BORDER_R = 0;
export const GEAR_E = 0.8;
/** Bouncer: outgoing normal speed = max(incoming * GEAR_KICK, GEAR_MIN_OUT), capped by MAX_BALL_SPEED. */
export const GEAR_KICK = 1.3;
export const GEAR_MIN_OUT = 380;
/** Seconds before the same gear can kick again (stops vibrating trapped balls). */
export const GEAR_COOLDOWN = 0.15;
/** Max boosted kicks per shot; further contacts are plain e=0.8 bounces so energy always decays. */
export const GEAR_MAX_KICKS = 6;
/** Fraction of the gear's surface (spin) velocity added to the outgoing ball: subtle. */
/** Gears are static bouncers: no spin is imparted. */
export const GEAR_SPIN_ADD = 0;
export const CUP_R = 10.5;
export const WALL_E = 0.8;
export const BUMPER_E = 1.1;
export const MAX_SPEED = 680;
export const MAX_BALL_SPEED = 760;
export const CUP_CAPTURE_SPEED = 330;
/** Slope/dash pads: authored ax/ay values are multiplied by this (units/s^2). */
export const SLOPE_GAIN = 5;
/** The cup gently pulls the ball in within this radius, so near-misses can drop. */
/** A ball whose swept path passes within CUP_R * CUP_SWEEP of the cup centre always sinks, at any speed. */
export const CUP_SWEEP = 0.55;
export const CUP_PULL_R = CUP_R * 2.2;
export const CUP_PULL_A = 900;
const REST_V = 12;
const MAX_SHOT_TIME = 25;

const FRICTION = {
  grass: { k: 0.495, c: 35.2 }, // +10% (playtest)
  sand: { k: 3.2, c: 140 },
};

export interface SegMotion {
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  w: number;
}
/** A capsule: segment a-b inflated by rad. */
export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  rad: number;
  mv?: SegMotion;
}

export type WorldEvent =
  | { type: 'wall'; strength: number }
  | { type: 'bump'; index: number; strength: number }
  | { type: 'gear'; index: number; strength: number }
  | { type: 'sunk' }
  | { type: 'rest' }
  | { type: 'escape' };

export interface MoverGeom {
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  /** Spin angle (radians) or 0. */
  angle: number;
  omega: number;
}

export interface World {
  hole: Hole;
  x: number;
  y: number;
  vx: number;
  vy: number;
  time: number;
  moving: boolean;
  sunk: boolean;
  lastX: number;
  lastY: number;
  escapes: number;
  shotTime: number;
  statics: Seg[];
  dyn: Seg[];
  mover: MoverGeom | null;
  events: WorldEvent[];
  gearCool: number[];
  gearKicks: number;
  restT: number;
  stallT: number;
  stallX: number;
  stallY: number;
}

export function moverGeom(m: Mover, t: number): MoverGeom {
  const w = (Math.PI * 2) / m.period;
  const a = w * t + m.phase;
  const s = Math.sin(a);
  const c = Math.cos(a);
  return { cx: m.x + m.dx * s, cy: m.y + m.dy * s, vx: m.dx * c * w, vy: m.dy * c * w, angle: 0, omega: 0 };
}

export function gearAngle(omegaPeriod: number, phase: number, t: number): number {
  return ((Math.PI * 2) / omegaPeriod) * t + phase;
}

function staticSegs(h: Hole): Seg[] {
  const segs: Seg[] = [];
  const loop = (pts: Vec[], rad: number) => {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      segs.push({ ax: p.x, ay: p.y, bx: q.x, by: q.y, rad });
    }
  };
  loop(h.boundary, BORDER_R);
  for (const s of h.solids) loop(s, BORDER_R);
  for (const w of h.walls) segs.push({ ax: w.x1, ay: w.y1, bx: w.x2, by: w.y2, rad: STICK_R });
  for (const r of h.blocks) {
    loop(
      [
        { x: r.x, y: r.y },
        { x: r.x + r.w, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ],
      BORDER_R,
    );
  }
  return segs;
}

function makeDyn(h: Hole): Seg[] {
  if (!h.mover) return [];
  const mk = (): Seg => ({ ax: 0, ay: 0, bx: 0, by: 0, rad: SLIDE_R, mv: { cx: 0, cy: 0, vx: 0, vy: 0, w: 0 } });
  return [mk(), mk(), mk(), mk()];
}

function updateDyn(w: World) {
  const m = w.hole.mover;
  if (!m) return;
  const g = moverGeom(m, w.time);
  w.mover = g;
  const d = w.dyn;
  for (const s of d) {
    s.mv!.cx = g.cx;
    s.mv!.cy = g.cy;
    s.mv!.vx = g.vx;
    s.mv!.vy = g.vy;
    s.mv!.w = 0;
  }
  const x1 = g.cx - m.w / 2;
  const x2 = g.cx + m.w / 2;
  const y1 = g.cy - m.h / 2;
  const y2 = g.cy + m.h / 2;
  const set = (s: Seg, ax: number, ay: number, bx: number, by: number) => {
    s.ax = ax;
    s.ay = ay;
    s.bx = bx;
    s.by = by;
  };
  set(d[0], x1, y1, x2, y1);
  set(d[1], x2, y1, x2, y2);
  set(d[2], x2, y2, x1, y2);
  set(d[3], x1, y2, x1, y1);
}

/** Create a world with the ball resting on the tee (optionally at a custom spot/time for searches). */
export function createWorld(hole: Hole, at?: { x: number; y: number; time?: number }): World {
  const x = at ? at.x : hole.tee.x;
  const y = at ? at.y : hole.tee.y;
  const w: World = {
    hole,
    x,
    y,
    vx: 0,
    vy: 0,
    time: at?.time ?? 0,
    moving: false,
    sunk: false,
    lastX: x,
    lastY: y,
    escapes: 0,
    shotTime: 0,
    statics: staticSegs(hole),
    dyn: makeDyn(hole),
    mover: null,
    events: [],
    gearCool: hole.gears.map(() => 0),
    gearKicks: 0,
    restT: 0,
    stallT: 0,
    stallX: x,
    stallY: y,
  };
  updateDyn(w);
  return w;
}

export function pointInPolygon(poly: Vec[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export const inRect = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Fire the ball. angle in radians (canvas coords), power 0..1. */
export function shoot(w: World, angle: number, power: number) {
  const sp = Math.max(0, Math.min(1, power)) * MAX_SPEED;
  w.vx = Math.cos(angle) * sp;
  w.vy = Math.sin(angle) * sp;
  w.moving = true;
  w.shotTime = 0;
  w.gearKicks = 0;
  w.restT = 0;
  w.stallT = 0;
  w.stallX = w.x;
  w.stallY = w.y;
  w.lastX = w.x;
  w.lastY = w.y;
}

function collideSeg(w: World, s: Seg) {
  const abx = s.bx - s.ax;
  const aby = s.by - s.ay;
  const l2 = abx * abx + aby * aby;
  let t = l2 > 0 ? ((w.x - s.ax) * abx + (w.y - s.ay) * aby) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = s.ax + abx * t;
  const qy = s.ay + aby * t;
  const dx = w.x - qx;
  const dy = w.y - qy;
  const R = BALL_R + s.rad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d < 1e-6) {
    const l = Math.sqrt(l2) || 1;
    nx = -aby / l;
    ny = abx / l;
  } else {
    nx = dx / d;
    ny = dy / d;
  }
  w.x = qx + nx * R;
  w.y = qy + ny * R;
  let svx = 0;
  let svy = 0;
  if (s.mv) {
    svx = s.mv.vx - s.mv.w * (qy - s.mv.cy);
    svy = s.mv.vy + s.mv.w * (qx - s.mv.cx);
  }
  const rvx = w.vx - svx;
  const rvy = w.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const e = -vn < 20 ? 0 : WALL_E;
    const k = (1 + e) * vn;
    w.vx = rvx - k * nx + svx;
    w.vy = rvy - k * ny + svy;
    if (-vn > 60) w.events.push({ type: 'wall', strength: Math.min(1, -vn / 450) });
  }
}

/**
 * Gears are high-energy spinning bouncers. On contact the ball's normal speed is replaced by
 * max(incoming * GEAR_KICK, GEAR_MIN_OUT) (capped at MAX_BALL_SPEED), keeping its tangential motion plus
 * a little (GEAR_SPIN_ADD) of the gear's surface velocity. A per-gear cooldown gives one kick per contact,
 * and only GEAR_MAX_KICKS boosted kicks happen per shot so a ball can never be pumped up forever.
 */
function collideGears(w: World) {
  const gs = w.hole.gears;
  for (let i = 0; i < gs.length; i++) {
    const gr = gs[i];
    const om = (Math.PI * 2) / gr.period;
    const dx = w.x - gr.x;
    const dy = w.y - gr.y;
    const R = BALL_R + gr.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d;
    const ny = dy / d;
    w.x = gr.x + nx * R;
    w.y = gr.y + ny * R;
    const vn = w.vx * nx + w.vy * ny;
    if (vn >= 0) continue;
    if (w.gearCool[i] > 0 || w.gearKicks >= GEAR_MAX_KICKS) {
      // plain bounce
      const e = -vn < 20 ? 0 : GEAR_E;
      w.vx -= (1 + e) * vn * nx;
      w.vy -= (1 + e) * vn * ny;
      continue;
    }
    const out = Math.min(MAX_BALL_SPEED, Math.max(-vn * GEAR_KICK, GEAR_MIN_OUT));
    const tx = w.vx - vn * nx;
    const ty = w.vy - vn * ny;
    const svx = -om * (w.y - gr.y) * GEAR_SPIN_ADD;
    const svy = om * (w.x - gr.x) * GEAR_SPIN_ADD;
    w.vx = tx + svx + nx * out;
    w.vy = ty + svy + ny * out;
    const sp = Math.hypot(w.vx, w.vy);
    if (sp > MAX_BALL_SPEED) {
      w.vx *= MAX_BALL_SPEED / sp;
      w.vy *= MAX_BALL_SPEED / sp;
    }
    w.gearCool[i] = GEAR_COOLDOWN;
    w.gearKicks++;
    w.events.push({ type: 'gear', index: i, strength: 1 });
  }
}

function collideBumpers(w: World) {
  const bs = w.hole.bumpers;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    const dx = w.x - b.x;
    const dy = w.y - b.y;
    const R = BALL_R + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d;
    const ny = dy / d;
    w.x = b.x + nx * R;
    w.y = b.y + ny * R;
    const vn = w.vx * nx + w.vy * ny;
    if (vn < 0) {
      const k = (1 + BUMPER_E) * vn;
      w.vx -= k * nx;
      w.vy -= k * ny;
      const sp = Math.hypot(w.vx, w.vy);
      if (sp > MAX_BALL_SPEED) {
        w.vx *= MAX_BALL_SPEED / sp;
        w.vy *= MAX_BALL_SPEED / sp;
      }
      w.events.push({ type: 'bump', index: i, strength: Math.min(1, -vn / 300) });
    }
  }
}

function stopBall(w: World) {
  w.vx = 0;
  w.vy = 0;
  w.moving = false;
  w.lastX = w.x;
  w.lastY = w.y;
  w.events.push({ type: 'rest' });
}

/** Advance the world by exactly one fixed step (DT). */
export function stepWorld(w: World) {
  w.time += DT;
  for (let i = 0; i < w.gearCool.length; i++) if (w.gearCool[i] > 0) w.gearCool[i] -= DT;
  updateDyn(w);
  if (w.sunk) return;

  if (!w.moving) {
    // A moving obstacle may still shove a resting ball.
    if (w.dyn.length) {
      for (const s of w.dyn) collideSeg(w, s);
      if (Math.hypot(w.vx, w.vy) > 1) {
        w.moving = true;
        w.restT = 0;
        w.stallT = 0;
        w.stallX = w.x;
        w.stallY = w.y;
        w.shotTime = 0;
      }
    }
    return;
  }

  w.shotTime += DT;
  const h = w.hole;

  // Slopes
  let ax = 0;
  let ay = 0;
  for (const s of h.slopes) {
    if (inRect(s, w.x, w.y)) {
      ax += s.ax * SLOPE_GAIN;
      ay += s.ay * SLOPE_GAIN;
    }
  }
  // Cup pull: a funnel around the hole accelerates the ball toward its centre.
  {
    const pdx = h.cup.x - w.x;
    const pdy = h.cup.y - w.y;
    const pd = Math.hypot(pdx, pdy);
    if (pd < CUP_PULL_R && pd > 0.001) {
      const a = CUP_PULL_A * (1 - pd / CUP_PULL_R);
      ax += (pdx / pd) * a;
      ay += (pdy / pd) * a;
    }
  }
  w.vx += ax * DT;
  w.vy += ay * DT;

  // Friction
  let onSand = false;
  for (const s of h.sand) if (inRect(s, w.x, w.y)) onSand = true;
  const f = onSand ? FRICTION.sand : FRICTION.grass;
  let sp = Math.hypot(w.vx, w.vy);
  if (sp > 0) {
    const ns = sp * Math.exp(-f.k * DT) - f.c * DT;
    if (ns <= 0) {
      w.vx = 0;
      w.vy = 0;
      sp = 0;
    } else {
      w.vx *= ns / sp;
      w.vy *= ns / sp;
      sp = ns;
    }
  }

  // Integrate
  const prevX = w.x;
  const prevY = w.y;
  w.x += w.vx * DT;
  w.y += w.vy * DT;

  // Collide (two passes resolves corners)
  for (let it = 0; it < 2; it++) {
    for (const s of w.statics) collideSeg(w, s);
    for (const s of w.dyn) collideSeg(w, s);
    collideBumpers(w);
    collideGears(w);
  }
  sp = Math.hypot(w.vx, w.vy);

  // Cup: swept dead-centre test along this step's path (any speed)
  {
    const sx = w.x - prevX;
    const sy = w.y - prevY;
    const l2 = sx * sx + sy * sy;
    let t = l2 > 0 ? ((h.cup.x - prevX) * sx + (h.cup.y - prevY) * sy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (Math.hypot(prevX + sx * t - h.cup.x, prevY + sy * t - h.cup.y) <= CUP_R * CUP_SWEEP) {
      w.x = h.cup.x;
      w.y = h.cup.y;
      w.sunk = true;
      w.moving = false;
      w.vx = 0;
      w.vy = 0;
      w.events.push({ type: 'sunk' });
      return;
    }
  }

  // Cup
  const cdx = h.cup.x - w.x;
  const cdy = h.cup.y - w.y;
  const cd = Math.hypot(cdx, cdy);
  if (cd < CUP_R) {
    if (sp < CUP_CAPTURE_SPEED) {
      w.sunk = true;
      w.moving = false;
      w.vx = 0;
      w.vy = 0;
      w.events.push({ type: 'sunk' });
      return;
    }
    // Too fast: rim around with a slight deflection toward the cup centre.
    const side = Math.sign(w.vx * cdy - w.vy * cdx) || 1;
    const rot = side * 3.2 * DT * (1 - cd / CUP_R);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const nvx = w.vx * c - w.vy * s;
    const nvy = w.vx * s + w.vy * c;
    w.vx = nvx * 0.9985;
    w.vy = nvy * 0.9985;
  }

  // Bug guard: never leave the boundary
  if (!Number.isFinite(w.x + w.y + w.vx + w.vy) || !pointInPolygon(h.boundary, w.x, w.y)) {
    w.x = w.lastX;
    w.y = w.lastY;
    w.vx = 0;
    w.vy = 0;
    w.moving = false;
    w.escapes++;
    w.events.push({ type: 'escape' });
    return;
  }

  // Rest detection
  const slopeA = Math.hypot(ax, ay);
  if (sp < REST_V && slopeA <= f.c) {
    w.restT += DT;
    if (w.restT > 0.12) {
      stopBall(w);
      return;
    }
  } else {
    w.restT = 0;
  }
  w.stallT += DT;
  if (w.stallT >= 0.5) {
    if (Math.hypot(w.x - w.stallX, w.y - w.stallY) < 1.5 && sp < 40) {
      stopBall(w);
      return;
    }
    w.stallT = 0;
    w.stallX = w.x;
    w.stallY = w.y;
  }
  if (w.shotTime > MAX_SHOT_TIME) stopBall(w);
}

/** Step until the ball is at rest or sunk (or maxSeconds elapse). Returns simulated seconds. */
export function settle(w: World, maxSeconds = 30): number {
  let t = 0;
  while ((w.moving || false) && !w.sunk && t < maxSeconds) {
    stepWorld(w);
    t += DT;
  }
  return t;
}
