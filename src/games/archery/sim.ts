/**
 * Pure archery simulation: seeded conditions, flight offsets and scoring.
 *
 * Coordinate system: "target units" (tu). The target centre is (0,0), +x is right,
 * +y is UP, and the outer edge of the scoring face is radius 1.0. Everything the
 * renderer needs is scaled from these units, so the maths is independent of screen size.
 */
import { mulberry32, randInt, randRange } from '../../core/seed';

// ---- structure -----------------------------------------------------------
export const ENDS = 3;
export const ARROWS_PER_END = 3;
export const MAX_SCORE = ENDS * ARROWS_PER_END * 10;

// ---- draw mechanics (CSS px of downward drag) ------------------------------
/** Downward drag that gives a full draw. */
export const FULL_DRAW_PX = 120;
/** Releasing below this draw fraction cancels the shot (no arrow spent). */
export const MIN_DRAW = 0.6;
/** Once at full draw the bow stays latched until the finger rises above this fraction,
 *  which frees the vertical axis for fine aiming while holding full draw. */
export const UNLATCH_FRACTION = 0.7;
/** Reticle px moved per finger px. */
export const AIM_GAIN = 1.0;

// ---- ballistics (tuned, see report) ------------------------------------------
/** Target-units of drop per unit of (1 - draw) per 50m. Full draw => zero drop ("zeroed"). */
export const DROP_K = 1.5;
/** Target-units of drift per (mph * metre). 8 mph at 70m ~ 0.5 tu (ring 5/6). */
export const WIND_K = 0.0009;
/** Vertical wind component is damped (gusts mostly push sideways). */
export const WIND_VERT = 0.5;

// ---- sway -------------------------------------------------------------------
export const SWAY_BASE = 0.015;
export const SWAY_MAX = 0.17;
/** Seconds at full draw until sway reaches its maximum. */
export const SWAY_GROW_SECS = 5;

// ---- scoring ---------------------------------------------------------------
export const X_RADIUS = 0.05;
const EPS = 1e-9;

export interface Wind {
  /** Whole mph, 0..10. */
  mph: number;
  /** Direction the wind blows TOWARD, radians, 0 = right, PI/2 = up (math convention). */
  angle: number;
}
export interface SwaySeed {
  px: number;
  py: number;
  fx: number;
  fy: number;
}
export interface EndConfig {
  distance: number;
  wind: Wind;
  sway: SwaySeed[];
}
export interface Vec {
  x: number;
  y: number;
}

/** Whole daily setup: identical for every player with the same seed. */
export function genConditions(seed: number): EndConfig[] {
  const rng = mulberry32((seed ^ 0xa4c1e5) >>> 0);
  const distRanges: [number, number][] = [
    [6, 7], // 30..35 step 5
    [9, 11], // 45..55
    [13, 15], // 65..75
  ];
  const windRanges: [number, number][] = [
    [1, 4],
    [3, 7],
    [6, 10],
  ];
  const ends: EndConfig[] = [];
  for (let e = 0; e < ENDS; e++) {
    const distance = randInt(rng, distRanges[e][0], distRanges[e][1]) * 5;
    const mph = randInt(rng, windRanges[e][0], windRanges[e][1]);
    const angle = randRange(rng, 0, Math.PI * 2);
    const sway: SwaySeed[] = [];
    for (let a = 0; a < ARROWS_PER_END; a++) {
      sway.push({
        px: randRange(rng, 0, Math.PI * 2),
        py: randRange(rng, 0, Math.PI * 2),
        fx: randRange(rng, 1.1, 1.6),
        fy: randRange(rng, 1.6, 2.3),
      });
    }
    ends.push({ distance, wind: { mph, angle }, sway });
  }
  return ends;
}

/** Map a finger drag (down distance) to draw fraction + latch state. */
export function computeDraw(dy: number, wasLatched: boolean): { draw: number; latched: boolean } {
  let latched = wasLatched;
  if (!latched && dy >= FULL_DRAW_PX) latched = true;
  else if (latched && dy < FULL_DRAW_PX * UNLATCH_FRACTION) latched = false;
  const draw = latched ? 1 : Math.max(0, Math.min(1, dy / FULL_DRAW_PX));
  return { draw, latched };
}

/**
 * Deterministic reticle sway (tu). `tDraw` = seconds since the draw began (phase),
 * `tFull` = seconds spent at full draw (amplitude grows with it).
 */
export function swayOffset(s: SwaySeed, tDraw: number, tFull: number): Vec {
  const k = Math.min(1, Math.max(0, tFull) / SWAY_GROW_SECS);
  const amp = SWAY_BASE + (SWAY_MAX - SWAY_BASE) * Math.pow(k, 1.4);
  return {
    x: amp * Math.sin(s.fx * tDraw + s.px),
    y: amp * Math.sin(s.fy * tDraw + s.py),
  };
}

/** Gravity drop in tu (always <= 0, i.e. downward). Full draw => 0. */
export function dropOffset(distance: number, draw: number): Vec {
  const d = Math.max(0, Math.min(1, draw));
  return { x: 0, y: -DROP_K * (1 - d) * (distance / 50) };
}

/** Wind drift in tu. */
export function windOffset(wind: Wind, distance: number): Vec {
  const m = wind.mph * distance * WIND_K;
  return { x: m * Math.cos(wind.angle), y: m * Math.sin(wind.angle) * WIND_VERT };
}

/** Where the arrow actually lands for a given aim point. */
export function impactPoint(aim: Vec, draw: number, distance: number, wind: Wind): Vec {
  const d = dropOffset(distance, draw);
  const w = windOffset(wind, distance);
  return { x: aim.x + d.x + w.x, y: aim.y + d.y + w.y };
}

/** The aim point that lands dead-centre (the "right answer"). */
export function perfectAim(draw: number, distance: number, wind: Wind): Vec {
  const d = dropOffset(distance, draw);
  const w = windOffset(wind, distance);
  return { x: -(d.x + w.x), y: -(d.y + w.y) };
}

/** Flight time in seconds: ~0.65 at 30m up to ~0.95 at 70m; weak draws are slower. Clamped 0.6..1.0. */
export function flightTime(distance: number, draw: number): number {
  const t = 0.45 + distance / 175 + (1 - draw) * 0.25;
  return Math.max(0.6, Math.min(1.0, t));
}

export interface ShotScore {
  /** 0 (miss) .. 10 */
  ring: number;
  /** Inner X ring (also counts as 10). */
  isX: boolean;
}

/** Ring k (10..1) spans radius up to (11 - k) / 10. Boundaries are inclusive (edge scores the higher ring). */
export function scoreShot(p: Vec): ShotScore {
  const r = Math.hypot(p.x, p.y);
  if (r > 1 + EPS) return { ring: 0, isX: false };
  const isX = r <= X_RADIUS + EPS;
  const ring = Math.max(1, 10 - Math.max(0, Math.ceil(r * 10 - EPS) - 1));
  return { ring, isX };
}

const GLYPHS = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
/** Compass glyph for the direction the wind blows toward. */
export function windGlyph(angle: number): string {
  const n = Math.round(angle / (Math.PI / 4));
  return GLYPHS[((n % 8) + 8) % 8];
}
