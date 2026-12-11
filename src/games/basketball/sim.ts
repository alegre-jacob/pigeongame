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
export const RIM_R = 0.45;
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
export const RESET_SECS = 0.4;
export const TIMEUP_SECS = 1.5;
export const LEVEL1_AT = 5;
export const LEVEL2_AT = 10;
export const SHIFT_AT = 7;
export const SHIFT_AMP = 0.45;

// ---- flick -> shot ----
export const LAUNCH_ANGLE = (58 * Math.PI) / 180;
/** Flick speed (screen heights per second) that is a perfect shot at the base hoop. */
export const PERFECT_SPEED = 2.0;
export const MIN_FLICK = 0.45;
/** Launch speed varies only 14% as fast as flick speed, so human speed jitter is forgiven... */
export const SPEED_COMP = 0.14;
/** ...until the flick passes this ratio, after which launch speed ramps up quickly (way too hard = over the board). */
export const KNEE = 1.2;
export const HI_SLOPE = 1.7;
const speedFactor = (ratio: number) =>
  ratio <= KNEE ? SPEED_COMP * (ratio - 1) : SPEED_COMP * (KNEE - 1) + HI_SLOPE * (ratio - KNEE);
const ratioFor = (g: number) =>
  g <= SPEED_COMP * (KNEE - 1) ? 1 + g / SPEED_COMP : KNEE + (g - SPEED_COMP * (KNEE - 1)) / HI_SLOPE;
export const YAW_GAIN = 0.5;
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

export function launchFromFlick(f: Flick): { vx: number; vy: number; vz: number } | null {
  const sp = Math.hypot(f.vx, f.vy);
  if (f.vy >= 0 || sp < MIN_FLICK) return null;
  const ang = clamp(Math.atan2(f.vx, -f.vy), -MAX_FLICK_ANGLE, MAX_FLICK_ANGLE);
  const ratio = clamp(sp / PERFECT_SPEED, 0.2, 2.6);
  const v = PERFECT_V * (1 + speedFactor(ratio));
  const yaw = ang * YAW_GAIN;
  const vh = v * Math.cos(LAUNCH_ANGLE);
  return { vx: vh * Math.sin(yaw), vy: v * Math.sin(LAUNCH_ANGLE), vz: vh * Math.cos(yaw) };
}

/** The flick that sends the ball from (x0, BALL_Y0, 0) through the centre of a rim at `target`. */
export function aimFlick(x0: number, target: Vec3): Flick {
  const dx = target.x - x0;
  const dist = Math.hypot(dx, target.z);
  const yaw = Math.atan2(dx, target.z);
  const v = speedToReach(dist, target.y);
  const ratio = ratioFor(v / PERFECT_V - 1);
  const sp = ratio * PERFECT_SPEED;
  const ang = yaw / YAW_GAIN;
  return { vx: sp * Math.sin(ang), vy: -sp * Math.cos(ang) };
}

// ---- hoop motion ----
export interface HoopConfig {
  pattern: 'glide' | 'brisk' | 'swoop';
  ampX: number;
  freqX: number;
  ampZ: number;
  freqZ: number;
  phase0X: number;
  phase0Z: number;
  /** Per-shot ball start offsets in [-1, 1] (scaled by SHIFT_AMP once shifting starts). */
  shifts: number[];
}

export function genHoopConfig(seed: number): HoopConfig {
  const r = mulberry32((seed ^ 0xba5c37) >>> 0);
  const pattern = (['glide', 'brisk', 'swoop'] as const)[Math.floor(r() * 3)];
  const base = { glide: 0.8, brisk: 1.05, swoop: 0.9 }[pattern];
  return {
    pattern,
    ampX: 0.7 + r() * 0.35,
    freqX: base + r() * 0.25,
    ampZ: pattern === 'swoop' ? 0.5 + r() * 0.15 : 0.25 + r() * 0.15,
    freqZ: base * (0.6 + r() * 0.3),
    phase0X: r() * Math.PI * 2,
    phase0Z: r() * Math.PI * 2,
    shifts: Array.from({ length: 80 }, () => r() * 2 - 1),
  };
}

export interface HoopPhase {
  x: number;
  z: number;
}
export const levelTarget = (baskets: number) => (baskets >= LEVEL2_AT ? 2 : baskets >= LEVEL1_AT ? 1 : 0);

/** Pure pose from accumulated phases and the (eased) difficulty level in [0, 2]. */
export function hoopPose(cfg: HoopConfig, ph: HoopPhase, level: number): Vec3 {
  const l1 = clamp(level, 0, 1);
  const l2 = clamp(level - 1, 0, 1);
  const ax = cfg.ampX * l1 * (1 + 0.2 * l2);
  const az = cfg.ampZ * l2;
  return { x: ax * Math.sin(ph.x + cfg.phase0X), y: HOOP_Y, z: HOOP_Z + az * Math.sin(ph.z + cfg.phase0Z) };
}
export const phaseRate = (cfg: HoopConfig, level: number) => {
  const l2 = clamp(level - 1, 0, 1);
  const m = 1 + 0.45 * l2;
  return { x: cfg.freqX * m, z: cfg.freqZ * m };
};
/** Where the hoop will be after `dt` more seconds if the level stays put (for bots/tests). */
export function hoopAfter(cfg: HoopConfig, ph: HoopPhase, level: number, dt: number): Vec3 {
  const r = phaseRate(cfg, level);
  return hoopPose(cfg, { x: ph.x + r.x * dt, z: ph.z + r.z * dt }, level);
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
export type Phase = 'ready' | 'flight' | 'reset' | 'timeup' | 'done';
export type GameEvent = 'shoot' | 'rim' | 'board' | 'make' | 'swish' | 'floor' | 'miss' | 'timeup' | 'done';

const SUB = 1 / 240;

export class Game {
  readonly cfg: HoopConfig;
  baskets = 0;
  swishes = 0;
  shots = 0;
  timeLeft = TIME_LIMIT;
  started = false;
  phase: Phase = 'ready';
  phaseT = 0;
  level = 0;
  ph: HoopPhase = { x: 0, z: 0 };
  hoop: Vec3;
  startX = 0;
  ball: Ball;
  touched = false;
  made = false;
  resolved = false;
  lastSwish = false;
  flightT = 0;
  netSway = 0;
  netT = 0;

  constructor(seed: number) {
    this.cfg = genHoopConfig(seed);
    this.hoop = hoopPose(this.cfg, this.ph, 0);
    this.ball = this.restBall();
  }

  private restBall(): Ball {
    return { x: this.startX, y: BALL_Y0, z: 0, vx: 0, vy: 0, vz: 0 };
  }

  canShoot() {
    return this.phase === 'ready' && this.timeLeft > 0;
  }

  /** Release a flick. Returns false (ball stays put) if it's not an upward, strong-enough flick. */
  shoot(f: Flick): boolean {
    if (!this.canShoot()) return false;
    const l = launchFromFlick(f);
    if (!l) return false;
    this.started = true;
    this.shots++;
    this.ball = { x: this.startX, y: BALL_Y0, z: 0, ...l };
    this.touched = false;
    this.made = false;
    this.resolved = false;
    this.flightT = 0;
    this.phase = 'flight';
    this.phaseT = 0;
    return true;
  }

  step(dt: number): GameEvent[] {
    const ev: GameEvent[] = [];
    // hoop
    const tl = levelTarget(this.baskets);
    this.level += clamp(tl - this.level, -dt, dt); // eases at 1 level/sec
    const rate = phaseRate(this.cfg, this.level);
    this.ph.x += rate.x * dt;
    this.ph.z += rate.z * dt;
    this.hoop = hoopPose(this.cfg, this.ph, this.level);
    this.netSway *= Math.exp(-2.2 * dt);
    this.netT += dt;
    // clock
    if (this.started && this.phase !== 'timeup' && this.phase !== 'done') this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.phaseT += dt;

    if (this.phase === 'flight' || this.phase === 'reset') this.integrate(dt, ev);

    if (this.phase === 'flight' && this.resolved) {
      this.phase = 'reset';
      this.phaseT = 0;
    } else if (this.phase === 'reset' && this.phaseT >= RESET_SECS) {
      this.nextBall();
    } else if (this.phase === 'ready' && this.timeLeft <= 0) {
      this.toTimeUp(ev);
    } else if (this.phase === 'timeup' && this.phaseT >= TIMEUP_SECS) {
      this.phase = 'done';
      ev.push('done');
    }
    return ev;
  }

  private nextBall() {
    const n = this.baskets;
    this.startX = n >= SHIFT_AT ? this.cfg.shifts[(this.shots + n) % this.cfg.shifts.length] * SHIFT_AMP : 0;
    this.ball = this.restBall();
    this.phase = 'ready';
    this.phaseT = 0;
  }

  private toTimeUp(ev: GameEvent[]) {
    this.phase = 'timeup';
    this.phaseT = 0;
    ev.push('timeup');
  }

  private integrate(dt: number, ev: GameEvent[]) {
    const b = this.ball;
    const live = this.phase === 'flight';
    const n = Math.max(1, Math.ceil(dt / SUB));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const py = b.y;
      b.vy -= GRAVITY * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      if (live) this.flightT += h;

      if (Math.abs(b.y - this.hoop.y) < BALL_R + 0.05 && collideRing(b, this.hoop)) {
        if (live && !this.touched) this.touched = true;
        ev.push('rim');
      }
      if (collideBoard(b, this.hoop)) {
        if (live) this.touched = true;
        ev.push('board');
      }
      // score: centre crosses the rim plane downward inside the ring
      if (live && !this.made && !this.resolved && b.vy < 0 && py > this.hoop.y && b.y <= this.hoop.y) {
        if (Math.hypot(b.x - this.hoop.x, b.z - this.hoop.z) < RIM_R) this.score(ev);
      }
      // net: funnel + drag
      if (this.made && b.y < this.hoop.y && b.y > this.hoop.y - NET_DEPTH - 0.2) {
        b.vx += (this.hoop.x - b.x) * 40 * h;
        b.vz += (this.hoop.z - b.z) * 40 * h;
        const damp = Math.exp(-6 * h);
        b.vx *= damp;
        b.vz *= damp;
        b.vy *= Math.exp(-1.4 * h);
      }
      if (b.z > WALL_Z - BALL_R && b.vz > 0) {
        b.z = WALL_Z - BALL_R;
        b.vz *= -0.4;
      }
      if (b.y < BALL_R && b.vy < 0) {
        b.y = BALL_R;
        if (b.vy < -1.5 ) ev.push('floor');
        b.vy = -b.vy * REST_FLOOR;
        b.vx *= 0.85;
        b.vz *= 0.85;
        if (live && !this.resolved) this.resolve(ev);
      }
      if (live && !this.resolved) {
        if (this.made ? b.y < this.hoop.y - NET_DEPTH - 0.15 : b.vy < 0 && b.y < this.hoop.y - 0.7) this.resolve(ev);
        else if (this.flightT > 4) this.resolve(ev);
      }
    }
  }

  private score(ev: GameEvent[]) {
    this.made = true;
    this.baskets++;
    this.lastSwish = !this.touched;
    if (this.lastSwish) this.swishes++;
    this.netSway = this.lastSwish ? 1 : 0.6;
    this.netT = 0;
    ev.push('make');
    if (this.lastSwish) ev.push('swish');
  }

  private resolve(ev: GameEvent[]) {
    this.resolved = true;
    if (!this.made) ev.push('miss');
  }

  /** Close out the clock for tests / when time has run out. */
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
