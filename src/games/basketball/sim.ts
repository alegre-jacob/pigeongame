/**
 * Basketball sim. Pure + deterministic: no DOM, no Math.random, no wall clock.
 * World units are metres. x = lateral (hoop centre 0), y = height, z = depth away from the shooter.
 * A flick (release velocity) maps to a launch velocity through a fixed, noise-free formula,
 * so the same flick always gives the same shot.
 */
import { mulberry32 } from '../../core/seed';

// ---- world ----
export const GRAVITY = 14;
export const BALL_R = 0.15;
export const RIM_R = 0.38;
export const HOOP_Y = 3.0;
export const HOOP_Z = 4.5;
export const BALL_Y0 = 1.0;
export const BOARD_GAP = 0.18; // rim edge to board face
export const BOARD_W = 2.0;
export const BOARD_BOTTOM = -0.35; // relative to rim height
export const BOARD_TOP = 0.95;
export const WALL_Z = 14;
export const REST_RIM = 0.55;
export const REST_BOARD = 0.62;
export const REST_FLOOR = 0.5;
export const NET_DEPTH = 0.55;

// ---- rules ----
export const TIME_LIMIT = 45;
export const TIMEUP_SECS = 1.5;
/** Ball spawn range: lateral x is +-SPAWN_X, depth z in [SPAWN_Z0, SPAWN_Z1] (metres, relative to the old fixed spot). */
export const SPAWN_X = 0.9;
export const SPAWN_Z0 = -0.5;
export const SPAWN_Z1 = 0.6;
/** Min distance between consecutive spawns. */
export const SPAWN_MIN_GAP = 0.6;
/** Depth error (m) added per radian of swipe-angle error from the ideal line; sign is per-spawn. */
export const DEPTH_K = 1.5;

// ---- flick -> shot ----
export const LAUNCH_ANGLE = (58 * Math.PI) / 180;
/** Nominal flick speed (screen heights per second) used by aimFlick; actual flick speed does not affect the shot. */
export const PERFECT_SPEED = 2.0;
/** Slowest flick (screen heights/s) that counts as a shot. */
export const MIN_FLICK = 0.45;
export const YAW_GAIN = 0.8;
export const MAX_FLICK_ANGLE = 0.9;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface Ball extends Vec3 {
  vx: number;
  vy: number;
  vz: number;
}
/** Release velocity in screen heights per second; y is screen-down (so an upward flick has vy < 0). */
export interface Flick {
  vx: number;
  vy: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Launch speed (m/s) at launch angle that carries the ball from (0, BALL_Y0, 0) through a rim point. */
export function speedToReach(dist: number, height: number, y0 = BALL_Y0): number {
  const c = Math.cos(LAUNCH_ANGLE);
  const rise = y0 + dist * Math.tan(LAUNCH_ANGLE) - height;
  return Math.sqrt((GRAVITY * dist * dist) / (2 * c * c * rise));
}
export const PERFECT_V = speedToReach(HOOP_Z, HOOP_Y);

export interface Spawn {
  x: number;
  z: number;
  /** +1: off-line swipes overshoot (back rim / board), -1: they fall short (front rim). */
  s: 1 | -1;
}
export const ORIGIN: Spawn = { x: 0, z: 0, s: 1 };
export const HOOP: Vec3 = { x: 0, y: HOOP_Y, z: HOOP_Z };

/** Deterministic per-seed spawn sequence; consecutive spawns are never near-identical. */
export function genSpawns(seed: number, n = 160): Spawn[] {
  const r = mulberry32((seed ^ 0x5b4a17) >>> 0);
  const out: Spawn[] = [];
  for (let i = 0; i < n; i++) {
    let sp: Spawn = ORIGIN;
    for (let tries = 0; tries < 30; tries++) {
      sp = {
        x: (r() * 2 - 1) * SPAWN_X,
        z: SPAWN_Z0 + r() * (SPAWN_Z1 - SPAWN_Z0),
        s: r() < 0.5 ? -1 : 1,
      };
      const p = out[i - 1];
      if (!p || Math.hypot(sp.x - p.x, (sp.z - p.z) * 1.2) >= SPAWN_MIN_GAP) break;
    }
    out.push(sp);
  }
  return out;
}

/** Swipe angle (rad, from vertical) that points the ball straight at the hoop from a spawn. */
export function idealAngle(sp: Spawn): number {
  return Math.atan2(HOOP.x - sp.x, HOOP_Z - sp.z) / YAW_GAIN;
}

/**
 * Fixed-power shot: only the swipe DIRECTION matters. The ball leaves on a fixed arc with the
 * power that carries it to the hoop's depth along that heading. A swipe off the ideal line by
 * delta also adds a depth error of +-DEPTH_K*|delta| (spawn-dependent sign), so slightly-off
 * shots clip the front/back rim and clearly-off ones miss wide. Fully deterministic.
 */
export function launchFromFlick(f: Flick, sp: Spawn = ORIGIN): { vx: number; vy: number; vz: number } | null {
  const speed = Math.hypot(f.vx, f.vy);
  if (f.vy >= 0 || speed < MIN_FLICK) return null;
  const ang = clamp(Math.atan2(f.vx, -f.vy), -MAX_FLICK_ANGLE, MAX_FLICK_ANGLE);
  const yaw = ang * YAW_GAIN;
  const dz = sp.s * DEPTH_K * Math.abs(ang - idealAngle(sp));
  const dist = (HOOP_Z - sp.z + dz) / Math.cos(yaw);
  const v = speedToReach(Math.max(1, dist), HOOP_Y);
  const vh = v * Math.cos(LAUNCH_ANGLE);
  return { vx: vh * Math.sin(yaw), vy: v * Math.sin(LAUNCH_ANGLE), vz: vh * Math.cos(yaw) };
}

/** The (perfect) flick that sends the ball from a spawn through the hoop centre. */
export function aimFlick(sp: Spawn = ORIGIN, off = 0): Flick {
  const ang = idealAngle(sp) + off;
  return { vx: PERFECT_SPEED * Math.sin(ang), vy: -PERFECT_SPEED * Math.cos(ang) };
}

// ---- collisions ----
/** Sphere vs ring (circle of points in the xz plane at c.y). Inelastic: never adds energy. */
export function collideRing(b: Ball, c: Vec3, R = RIM_R, r = BALL_R, e = REST_RIM): boolean {
  const dx = b.x - c.x;
  const dz = b.z - c.z;
  const rho = Math.hypot(dx, dz);
  const ux = rho < 1e-9 ? 1 : dx / rho;
  const uz = rho < 1e-9 ? 0 : dz / rho;
  let nx = b.x - (c.x + ux * R);
  let ny = b.y - c.y;
  let nz = b.z - (c.z + uz * R);
  const d = Math.hypot(nx, ny, nz);
  if (d >= r || d < 1e-9) return false;
  nx /= d;
  ny /= d;
  nz /= d;
  b.x += nx * (r - d);
  b.y += ny * (r - d);
  b.z += nz * (r - d);
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return false;
  const tx = b.vx - vn * nx;
  const ty = b.vy - vn * ny;
  const tz = b.vz - vn * nz;
  const nvn = -e * vn;
  b.vx = nvn * nx + tx * 0.95;
  b.vy = nvn * ny + ty * 0.95;
  b.vz = nvn * nz + tz * 0.95;
  return true;
}

export function boardZ(hoop: Vec3) {
  return hoop.z + RIM_R + BOARD_GAP;
}
export function collideBoard(b: Ball, hoop: Vec3, r = BALL_R, e = REST_BOARD): boolean {
  const zb = boardZ(hoop);
  if (b.z + r <= zb || b.vz <= 0) return false;
  if (Math.abs(b.x - hoop.x) > BOARD_W / 2 + r) return false;
  if (b.y < hoop.y + BOARD_BOTTOM - r || b.y > hoop.y + BOARD_TOP + r) return false;
  b.z = zb - r;
  b.vz = -e * b.vz;
  b.vx *= 0.92;
  b.vy *= 0.92;
  return true;
}

// ---- game ----
export type Phase = 'play' | 'timeup' | 'done';
export type GameEvent = 'shoot' | 'rim' | 'board' | 'make' | 'swish' | 'floor' | 'miss' | 'ball' | 'timeup' | 'done';

const SUB = 1 / 240;
/** Fixed delay between releasing a shot and the next ball appearing, whatever the last ball is doing. */
export const SPAWN_DELAY = 0.55;
/** How long a finished ball lingers (bouncing / fading) before it is removed. */
export const LINGER_SECS = 0.8;
export const REST_BALL = 0.8;

/** Sphere-sphere elastic collision, equal masses. Never adds energy. Returns true on contact. */
export function collideBalls(a: Ball, b: Ball, r = BALL_R, e = REST_BALL): boolean {
  let nx = b.x - a.x;
  let ny = b.y - a.y;
  let nz = b.z - a.z;
  const d = Math.hypot(nx, ny, nz);
  if (d >= 2 * r) return false;
  if (d < 1e-9) {
    nx = 1;
    ny = 0;
    nz = 0;
  } else {
    nx /= d;
    ny /= d;
    nz /= d;
  }
  const push = (2 * r - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.y += ny * push;
  b.z += nz * push;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
  if (vn >= 0) return true;
  const j = (-(1 + e) * vn) / 2;
  a.vx -= j * nx;
  a.vy -= j * ny;
  a.vz -= j * nz;
  b.vx += j * nx;
  b.vy += j * ny;
  b.vz += j * nz;
  return true;
}

/** A shot ball. Each one resolves (make / miss) independently. */
export interface FlightBall extends Ball {
  touched: boolean;
  made: boolean;
  swish: boolean;
  resolved: boolean;
  age: number;
  /** Seconds since it resolved (drives fade-out and removal). */
  deadT: number;
  restT: number;
}

export class Game {
  readonly spawns: Spawn[];
  readonly hoop: Vec3 = HOOP;
  baskets = 0;
  swishes = 0;
  shots = 0;
  timeLeft = TIME_LIMIT;
  started = false;
  phase: Phase = 'play';
  phaseT = 0;
  /** The spawn of the waiting ball (also the last one while the next is on its way). */
  startX = 0;
  startZ = 0;
  startS: 1 | -1 = 1;
  /** The ball waiting to be shot, or null during the spawn delay / after time-up. */
  ready: Ball | null;
  readyAge = 0;
  balls: FlightBall[] = [];
  private spawnIn = -1;
  rimShake = 0;
  rimT = 0;
  lastSwish = false;
  netSway = 0;
  netT = 0;

  constructor(seed: number) {
    this.spawns = genSpawns(seed);
    this.applySpawn(0);
    this.ready = this.restBall();
  }

  private applySpawn(i: number) {
    const sp = this.spawns[i % this.spawns.length];
    this.startX = sp.x;
    this.startZ = sp.z;
    this.startS = sp.s;
  }

  private restBall(): Ball {
    return { x: this.startX, y: BALL_Y0, z: this.startZ, vx: 0, vy: 0, vz: 0 };
  }

  canShoot() {
    return this.phase === 'play' && this.ready !== null && this.timeLeft > 0;
  }

  /** Balls still deciding make / miss. */
  get live() {
    return this.balls.filter((b) => !b.resolved).length;
  }

  /** Release a flick. Returns false (ball stays put) if it's not an upward, strong-enough flick. */
  shoot(f: Flick): boolean {
    if (!this.canShoot()) return false;
    const l = launchFromFlick(f, { x: this.startX, z: this.startZ, s: this.startS });
    if (!l) return false;
    this.started = true;
    this.shots++;
    this.balls.push({
      x: this.startX, y: BALL_Y0, z: this.startZ, ...l,
      touched: false, made: false, swish: false, resolved: false, age: 0, deadT: 0, restT: 0,
    });
    this.ready = null;
    this.spawnIn = SPAWN_DELAY;
    return true;
  }

  step(dt: number): GameEvent[] {
    const ev: GameEvent[] = [];
    this.netSway *= Math.exp(-2.2 * dt);
    this.netT += dt;
    this.rimT += dt;
    this.rimShake *= Math.exp(-5 * dt);
    this.phaseT += dt;
    if (this.started && this.phase === 'play') this.timeLeft = Math.max(0, this.timeLeft - dt);

    // constant cadence: the next ball arrives a fixed delay after release
    if (this.ready) this.readyAge += dt;
    else if (this.phase === 'play' && this.spawnIn >= 0) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0 && this.timeLeft > 0) {
        this.applySpawn(this.shots);
        this.ready = this.restBall();
        this.readyAge = 0;
        this.spawnIn = -1;
      }
    }

    this.integrate(dt, ev);
    this.balls = this.balls.filter((b) => !b.resolved || b.deadT < LINGER_SECS);

    if (this.phase === 'play' && this.timeLeft <= 0 && this.live === 0) {
      this.ready = null;
      this.phase = 'timeup';
      this.phaseT = 0;
      ev.push('timeup');
    } else if (this.phase === 'timeup' && this.phaseT >= TIMEUP_SECS) {
      this.phase = 'done';
      ev.push('done');
    }
    return ev;
  }

  private integrate(dt: number, ev: GameEvent[]) {
    if (!this.balls.length) return;
    const n = Math.max(1, Math.ceil(dt / SUB));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      for (const b of this.balls) this.stepBall(b, h, ev);
      for (let a = 0; a < this.balls.length; a++) {
        for (let c = a + 1; c < this.balls.length; c++) {
          if (collideBalls(this.balls[a], this.balls[c])) {
            if (!this.balls[a].resolved) this.balls[a].touched = true;
            if (!this.balls[c].resolved) this.balls[c].touched = true;
          }
        }
      }
    }
  }

  private stepBall(f: FlightBall, h: number, ev: GameEvent[]) {
    const b = f;
    const live = !f.resolved;
    f.age += h;
    if (!live) f.deadT += h;
    const py = b.y;
    b.vy -= GRAVITY * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    b.z += b.vz * h;

    if (Math.abs(b.y - this.hoop.y) < BALL_R + 0.05 && collideRing(b, this.hoop)) {
      if (live) f.touched = true;
      this.rimShake = 1;
      this.rimT = 0;
      this.netSway = Math.max(this.netSway, 0.3);
      ev.push('rim');
    }
    if (collideBoard(b, this.hoop)) {
      if (live) f.touched = true;
      ev.push('board');
    }
    // score: centre crosses the rim plane downward inside the ring
    if (live && !f.made && b.vy < 0 && py > this.hoop.y && b.y <= this.hoop.y) {
      if (Math.hypot(b.x - this.hoop.x, b.z - this.hoop.z) < RIM_R) this.score(f, ev);
    }
    // net: funnel + drag
    if (f.made && b.y < this.hoop.y && b.y > this.hoop.y - NET_DEPTH - 0.2) {
      b.vx += (this.hoop.x - b.x) * 40 * h;
      b.vz += (this.hoop.z - b.z) * 40 * h;
      const damp = Math.exp(-6 * h);
      b.vx *= damp;
      b.vz *= damp;
      b.vy *= Math.exp(-1.4 * h);
    }
    // a ball balanced on the rim gets nudged off after ~0.8s
    if (live && !f.made && Math.abs(b.y - this.hoop.y) < BALL_R + 0.12 && Math.hypot(b.vx, b.vy, b.vz) < 0.9) {
      f.restT += h;
      if (f.restT > 0.8) {
        const dx = b.x - this.hoop.x;
        const dz = b.z - this.hoop.z;
        const d = Math.hypot(dx, dz) || 1;
        b.vx += (dx / d) * 1.2;
        b.vz += (dz / d) * 1.2;
        b.vy -= 0.5;
        f.restT = 0;
      }
    } else f.restT = 0;
    if (b.z > WALL_Z - BALL_R && b.vz > 0) {
      b.z = WALL_Z - BALL_R;
      b.vz *= -0.4;
    }
    if (b.y < BALL_R && b.vy < 0) {
      b.y = BALL_R;
      if (b.vy < -1.5) ev.push('floor');
      b.vy = -b.vy * REST_FLOOR;
      b.vx *= 0.85;
      b.vz *= 0.85;
      if (live) this.resolve(f, ev);
    }
    if (live && !f.resolved) {
      if (f.made ? b.y < this.hoop.y - NET_DEPTH - 0.15 : b.vy < 0 && b.y < this.hoop.y - 0.7) this.resolve(f, ev);
      else if (f.age > 4) this.resolve(f, ev);
    }
  }

  private score(f: FlightBall, ev: GameEvent[]) {
    f.made = true;
    this.baskets++;
    f.swish = !f.touched;
    this.lastSwish = f.swish;
    if (f.swish) this.swishes++;
    this.netSway = f.swish ? 1 : 0.6;
    this.netT = 0;
    ev.push('make');
    if (f.swish) ev.push('swish');
  }

  private resolve(f: FlightBall, ev: GameEvent[]) {
    f.resolved = true;
    f.deadT = 0;
    if (!f.made) ev.push('miss');
  }

  get over() {
    return this.phase === 'done';
  }
}

export function resultDetail(g: Game) {
  const s = g.swishes;
  return {
    summary: `${g.baskets} basket${g.baskets === 1 ? '' : 's'} · ${s} swish${s === 1 ? '' : 'es'}`,
    stats: [
      { label: 'Baskets', value: String(g.baskets) },
      { label: 'Swishes', value: String(s) },
      { label: 'Shots', value: String(g.shots) },
    ],
  };
}
