/**
 * Pure darts simulation: board geometry + scoring, seeded sway/draft, flick mapping.
 *
 * Coordinates are board millimetres: board centre (0,0), +x right, +y UP. Everything the
 * renderer needs is scaled from these, so the maths is independent of screen size.
 */
import { mulberry32, randRange } from '../../core/seed';

// ---- structure -------------------------------------------------------------
export const ROUNDS = 3;
export const DARTS_PER_ROUND = 3;
export const TOTAL_DARTS = ROUNDS * DARTS_PER_ROUND;
/** Perfect game: nine treble 20s. */
export const MAX_SCORE = TOTAL_DARTS * 60;

// ---- board (real proportions, mm) ---------------------------------------------
export const BULL_R = 6.35;
export const OUTER_BULL_R = 15.9;
export const TREBLE_IN = 99;
export const TREBLE_OUT = 107;
export const DOUBLE_IN = 162;
export const DOUBLE_OUT = 170;
/** Visual radius of the whole board incl. the number ring (not scoring). */
export const BOARD_R = 200;
/** Clockwise from the top. */
export const SEGMENTS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;

export interface Vec {
  x: number;
  y: number;
}
export type Ring = 'miss' | 'single' | 'treble' | 'double' | 'outer' | 'bull';
export interface DartScore {
  points: number;
  ring: Ring;
  /** Board number 1..20 for single/treble/double, else 0. */
  segment: number;
  /** Short code: S20, T20, D16, 25, BULL, Miss. */
  code: string;
  /** Score pop text: "T20 60", "D16 32", "BULL 50", "25", "18", "Miss". */
  pop: string;
}

/** Index 0..19 into SEGMENTS for a point (segment 0 is centred on straight up). */
export function segmentIndex(p: Vec): number {
  let a = Math.atan2(p.x, p.y); // 0 = up, clockwise positive
  if (a < 0) a += Math.PI * 2;
  const w = Math.PI / 10;
  return Math.floor((a + w / 2) / w) % 20;
}

const EPS = 1e-9;
/** Standard dartboard scoring. Ring edges are inclusive of the higher-scoring ring. */
export function scorePoint(p: Vec): DartScore {
  const r = Math.hypot(p.x, p.y);
  if (r <= BULL_R + EPS) return { points: 50, ring: 'bull', segment: 0, code: 'BULL', pop: 'BULL 50' };
  if (r <= OUTER_BULL_R + EPS) return { points: 25, ring: 'outer', segment: 0, code: '25', pop: '25' };
  if (r > DOUBLE_OUT + EPS) return { points: 0, ring: 'miss', segment: 0, code: 'Miss', pop: 'Miss' };
  const n = SEGMENTS[segmentIndex(p)];
  if (r >= DOUBLE_IN - EPS) return { points: n * 2, ring: 'double', segment: n, code: `D${n}`, pop: `D${n} ${n * 2}` };
  if (r >= TREBLE_IN - EPS && r <= TREBLE_OUT + EPS) return { points: n * 3, ring: 'treble', segment: n, code: `T${n}`, pop: `T${n} ${n * 3}` };
  return { points: n, ring: 'single', segment: n, code: `S${n}`, pop: String(n) };
}

// ---- daily setup ---------------------------------------------------------------
export interface SwaySeed {
  f1: number;
  f2: number;
  g1: number;
  g2: number;
  p1: number;
  p2: number;
  q1: number;
  q2: number;
  /** Tilt (rad) of the stuck dart's body, purely cosmetic. */
  tilt: number;
}
export interface Setup {
  /** Constant lateral drift (mm) applied to every dart of a round. */
  drift: Vec[];
  sway: SwaySeed[];
}

export const DRIFT_MIN = 2;
export const DRIFT_MAX = 7;

/** Whole daily setup: identical for every player with the same seed. */
export function genSetup(seed: number): Setup {
  const rng = mulberry32((seed ^ 0xda7a5) >>> 0);
  const drift: Vec[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    const mag = randRange(rng, DRIFT_MIN, DRIFT_MAX);
    const ang = randRange(rng, 0, Math.PI * 2);
    drift.push({ x: Math.round(mag * Math.cos(ang) * 10) / 10, y: Math.round(mag * Math.sin(ang) * 10) / 10 });
  }
  const sway: SwaySeed[] = [];
  for (let d = 0; d < TOTAL_DARTS; d++) {
    sway.push({
      f1: randRange(rng, 1.3, 2.1),
      f2: randRange(rng, 2.6, 3.9),
      g1: randRange(rng, 1.1, 1.9),
      g2: randRange(rng, 2.4, 3.6),
      p1: randRange(rng, 0, Math.PI * 2),
      p2: randRange(rng, 0, Math.PI * 2),
      q1: randRange(rng, 0, Math.PI * 2),
      q2: randRange(rng, 0, Math.PI * 2),
      tilt: randRange(rng, -0.4, 0.4),
    });
  }
  return { drift, sway };
}

// ---- sway --------------------------------------------------------------------
export const SWAY_BASE = 3.5;
export const SWAY_GROW = 7.5;
export const SWAY_GROW_SECS = 4;
/** After this long the arm tires and sway grows noticeably. */
export const TIRED_AT = 6;
export const TIRED_EXTRA = 22;
export const TIRED_SECS = 4;

const sstep = (x: number) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};
/** Sway amplitude (mm) after holding for `t` seconds. */
export function swayAmp(t: number): number {
  return SWAY_BASE + SWAY_GROW * sstep(t / SWAY_GROW_SECS) + TIRED_EXTRA * sstep((t - TIRED_AT) / TIRED_SECS);
}
/** Deterministic smooth sway (mm) after holding `t` seconds. */
export function swayOffset(s: SwaySeed, t: number): Vec {
  const a = swayAmp(t);
  return {
    x: a * (0.65 * Math.sin(s.f1 * t + s.p1) + 0.35 * Math.sin(s.f2 * t + s.p2)),
    y: a * (0.65 * Math.sin(s.g1 * t + s.q1) + 0.35 * Math.sin(s.g2 * t + s.q2)),
  };
}

// ---- input mapping ---------------------------------------------------------------
/** Reticle starts here (mm) each dart; the player moves it up onto the target. */
export const AIM_START: Vec = { x: 0, y: -40 };
/** Board mm moved per finger mm-equivalent (px / pxPerMm) . */
export const AIM_GAIN = 0.85;
export const AIM_LIMIT = 240;

export interface Sample {
  x: number;
  y: number;
  t: number;
}
/** Velocity (px/s, screen coords: +y down) over the last `windowMs` of samples. */
export function flickVelocity(samples: Sample[], windowMs = 100): Vec {
  if (samples.length < 2) return { x: 0, y: 0 };
  const last = samples[samples.length - 1];
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break;
    first = samples[i];
  }
  const dt = (last.t - first.t) / 1000;
  if (dt < 0.012) return { x: 0, y: 0 };
  return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
}

/** Ideal upward flick speed band, in play-area widths per second. */
export const BAND_LO = 2.2;
export const BAND_HI = 5.0;
/** mm of vertical error per (width/s) outside the band. */
export const BAND_K = 30;
export const BAND_MAX_ERR = 90;
/** Sideways flick skew (mm per width/s), clamped. */
export const SIDE_K = 4;
export const SIDE_MAX = 15;
/** Moderate flick used in tests/hints. */
export const IDEAL_SPEED = (BAND_LO + BAND_HI) / 2;

/** Flick speed (play widths/s, up positive) -> vertical error mm (negative = drops low). */
export function flickError(up: number, side = 0): Vec {
  let y = 0;
  if (up < BAND_LO) y = (up - BAND_LO) * BAND_K;
  else if (up > BAND_HI) y = (up - BAND_HI) * BAND_K;
  y = Math.max(-BAND_MAX_ERR, Math.min(BAND_MAX_ERR, y));
  const x = Math.max(-SIDE_MAX, Math.min(SIDE_MAX, side * SIDE_K));
  return { x, y };
}

/** Final landing point: aim (with sway already added) + flick error + round draft. */
export function resolveThrow(aim: Vec, up: number, side: number, drift: Vec): Vec {
  const e = flickError(up, side);
  return { x: aim.x + e.x + drift.x, y: aim.y + e.y + drift.y };
}

/** Releasing this early with almost no flick is treated as an accidental tap. */
export function isTap(held: number, up: number): boolean {
  return held < 0.15 && up < 0.3;
}

/** Compass-ish glyph for draft direction (blowing toward). */
export function driftStrength(d: Vec): number {
  return Math.hypot(d.x, d.y);
}
