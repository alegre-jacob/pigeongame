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
export interface Setup {
  /** Constant lateral drift (mm) applied to every dart of a round. */
  drift: Vec[];
  /** Cosmetic tilt (rad) of each stuck dart. */
  tilt: number[];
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
  const tilt: number[] = [];
  for (let d = 0; d < TOTAL_DARTS; d++) tilt.push(randRange(rng, -0.4, 0.4));
  return { drift, tilt };
}

// ---- swipe -> landing ------------------------------------------------------------
export interface Sample {
  x: number;
  y: number;
  t: number;
}
/** Window over which swipe velocity is measured (ms). */
export const VEL_WINDOW = 80;
/** If the last move is older than this before release, the release counts as slow. */
export const STALE_MS = 60;

/**
 * Swipe velocity (px/s, screen coords, +y down) over the last `windowMs` ending at the final
 * sample (the release). Positions are interpolated at the window start, so sparse mouse
 * events give the same answer as dense touch events of the same motion.
 */
export function swipeVelocity(samples: Sample[], windowMs = VEL_WINDOW, staleMs = STALE_MS): Vec {
  const n = samples.length;
  if (n < 2) return { x: 0, y: 0 };
  const last = samples[n - 1];
  if (last.t - samples[n - 2].t > staleMs) return { x: 0, y: 0 };
  const cut = last.t - windowMs;
  let sx = samples[0].x;
  let sy = samples[0].y;
  let st = samples[0].t;
  for (let i = n - 2; i >= 0; i--) {
    const a = samples[i];
    if (a.t <= cut) {
      const b = samples[i + 1];
      const f = b.t === a.t ? 0 : (cut - a.t) / (b.t - a.t);
      sx = a.x + (b.x - a.x) * f;
      sy = a.y + (b.y - a.y) * f;
      st = cut;
      break;
    }
  }
  const dt = (last.t - st) / 1000;
  if (dt < 0.01) return { x: 0, y: 0 };
  return { x: (last.x - sx) / dt, y: (last.y - sy) / dt };
}

/** Ideal upward swipe speed, in play-area heights per second (mouse flick ~1.5-3, thumb ~2-4). */
export const IDEAL_SPEED = 2.5;
/** Fractional speed change that moves the landing by one board radius (170 mm). */
export const SPEED_PER_R = 1.2;
/** Upward speeds below this (heights/s) are not a throw. */
export const MIN_UP = 0.35;
/** Max |tan(angle)| honoured. */
export const MAX_TAN = 2;
/** Landing is clamped to this radius (mm) so wild throws still stick somewhere on screen. */
export const LAND_LIMIT = 235;

export interface Geom {
  /** Board centre on screen (px). */
  cx: number;
  cy: number;
  /** px per board mm. */
  s: number;
  /** Play-area height (px), used to normalise speed. */
  H: number;
}

/** Upward speed in play heights per second. */
export function upSpeed(v: Vec, H: number): number {
  return -v.y / H;
}
export function isThrow(v: Vec, H: number): boolean {
  return upSpeed(v, H) >= MIN_UP;
}

/**
 * Pure landing function of the release point and swipe velocity. No randomness, no preview.
 * x: release x plus the swipe direction projected up to the board's centre line.
 * y: swipe speed maps linearly; IDEAL_SPEED lands at bull height.
 */
export function landing(release: Vec, v: Vec, g: Geom): Vec {
  const up = Math.max(1e-6, upSpeed(v, g.H));
  const tan = Math.max(-MAX_TAN, Math.min(MAX_TAN, (v.x / g.H) / up));
  const dist = Math.max(40, release.y - g.cy);
  const xmm = (release.x + tan * dist - g.cx) / g.s;
  const ymm = ((up / IDEAL_SPEED - 1) / SPEED_PER_R) * DOUBLE_OUT;
  const r = Math.hypot(xmm, ymm);
  const k = r > LAND_LIMIT ? LAND_LIMIT / r : 1;
  return { x: xmm * k, y: ymm * k };
}

export function resolveThrow(release: Vec, v: Vec, g: Geom, drift: Vec): Vec {
  const p = landing(release, v, g);
  return { x: p.x + drift.x, y: p.y + drift.y };
}

export function driftStrength(d: Vec): number {
  return Math.hypot(d.x, d.y);
}
