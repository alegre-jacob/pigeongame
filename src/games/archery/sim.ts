/**
 * Pure archery simulation: seeded conditions, flight offsets and scoring.
 *
 * Coordinate system: "target units" (tu). The target centre is (0,0), +x is right,
 * +y is UP, and the outer edge of the scoring face is radius 1.0. Everything the
 * renderer needs is scaled from these units, so the maths is independent of screen size.
 */
import { mulberry32, randInt, randRange } from '../../core/seed';

// ---- structure -----------------------------------------------------------
/** One set of arrows per day. */
export const ENDS = 1;
export const ARROWS_PER_END = 3;
export const MAX_SCORE = ENDS * ARROWS_PER_END * 10;

// ---- hold-to-draw timing (seconds held) -----------------------------------------
/** Time to auto-draw to full. Releasing earlier cancels (no arrow spent). */
export const DRAW_SECS = 1.0;
/** Delay after full draw before the red timer ring appears (and the aim timer + sway ramp start). */
export const RING_DELAY = 0.5;
/** Seconds held when the ring appears. */
export const RING_AT = DRAW_SECS + RING_DELAY;
/** Ring appears this long after full draw; time from ring appearing to auto-fire. */
export const AIM_SECS = 3.5;
/** Reticle px moved per finger/mouse px. */
export const AIM_GAIN = 0.75;

// ---- ballistics (tuned, see report) ------------------------------------------
/** Target-units of drift per (wind unit * metre). Displayed wind 4.0 at 70m ~ 0.5 tu (ring 5/6). Linear in the displayed number. */
export const WIND_K = 0.0018;
/** Reticle spawns this far from the bullseye (target radii) when full draw is reached. */
export const START_MIN = 0.45;
export const START_MAX = 0.85;
/** Half-width (rad) of the excluded wedge straight up, so the reticle never rests under the wind pill. */
export const START_UP_EXCLUDE = Math.PI / 6;
/** Vertical wind component is damped (gusts mostly push sideways). */
export const WIND_VERT = 0.5;

// ---- laggy reticle (under-damped spring toward the finger target) ----------------
/** Spring stiffness (omega^2, 1/s^2): omega ~ 4.7 rad/s. */
export const SPRING_K = 22;
/** Damping ratio: 0.6 gives ~9% overshoot, settling in roughly 1.5s. */
export const SPRING_ZETA = 0.6;
export interface SpringState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
/** Advance the reticle spring by dt toward `target` (sub-stepped for stability). */
export function springStep(s: SpringState, target: Vec, dt: number): SpringState {
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  const c = 2 * SPRING_ZETA * Math.sqrt(SPRING_K);
  let { x, y, vx, vy } = s;
  for (let i = 0; i < n; i++) {
    vx += (SPRING_K * (target.x - x) - c * vx) * h;
    vy += (SPRING_K * (target.y - y) - c * vy) * h;
    x += vx * h;
    y += vy * h;
  }
  return { x, y, vx, vy };
}

// ---- reticle presentation / input mapping -------------------------------------
/** Seconds for the reticle to fade/scale in once the press starts. */
export const RETICLE_FADE = 0.15;
/** 0 before the press (no reticle at rest); fades in over RETICLE_FADE once drawing starts. */
export function reticleAlpha(phase: string, held: number): number {
  if (phase !== 'drawing') return 0;
  return Math.max(0, Math.min(1, held / RETICLE_FADE));
}
/** Total on-screen span (px) of the small crosshair: ~0.19 of the face radius, 14..28px. */
export function reticleSpan(R: number): number {
  return Math.max(14, Math.min(28, R * 0.19));
}
/**
 * Where the reticle spring is aiming (tu, y up): the seeded start offset plus the
 * finger/mouse movement since the press point. Tracked from the moment of press.
 */
export function aimTarget(start: Vec, press: Vec, p: Vec, R: number, gain = AIM_GAIN): Vec {
  return { x: start.x + ((p.x - press.x) * gain) / R, y: start.y - ((p.y - press.y) * gain) / R };
}

// ---- sway -------------------------------------------------------------------
export const SWAY_BASE = 0.015;
export const SWAY_MAX = 0.17;

// ---- scoring ---------------------------------------------------------------
const EPS = 1e-9;

export interface Wind {
  /** Displayed wind number, 0.0..5.0 in 0.1 steps. */
  speed: number;
  /** Direction the wind blows TOWARD, radians, 0 = right, PI/2 = up (math convention). */
  angle: number;
}
export interface SwaySeed {
  px: number;
  py: number;
  fx: number;
  fy: number;
  /** Where the reticle appears at full draw (tu, y up). */
  start: Vec;
}
export interface EndConfig {
  distance: number;
  /** One wind per arrow (changes every shot). */
  winds: Wind[];
  sway: SwaySeed[];
}
export interface Vec {
  x: number;
  y: number;
}

export const MIN_DISTANCE = 20;
export const MAX_DISTANCE = 70;
/** Per-arrow wind (displayed number) is drawn uniformly from this range, independent of distance. */
export const WIND_MIN = 0.3;
export const WIND_MAX = 5.0;

/** Whole daily setup: identical for every player with the same seed. */
export function genConditions(seed: number): EndConfig[] {
  const rng = mulberry32((seed ^ 0xa4c1e5) >>> 0);
  const ends: EndConfig[] = [];
  for (let e = 0; e < ENDS; e++) {
    // today's range: 20..70m in 5m steps, uniform over the seed space
    const distance = randInt(rng, MIN_DISTANCE / 5, MAX_DISTANCE / 5) * 5;
    const winds: Wind[] = [];
    const sway: SwaySeed[] = [];
    for (let a = 0; a < ARROWS_PER_END; a++) {
      winds.push({ speed: Math.round(randRange(rng, WIND_MIN, WIND_MAX) * 10) / 10, angle: randRange(rng, 0, Math.PI * 2) });
      const sr = randRange(rng, START_MIN, START_MAX);
      // any direction except the 60-degree wedge pointing straight up
      const sa = Math.PI / 2 + START_UP_EXCLUDE + randRange(rng, 0, Math.PI * 2 - 2 * START_UP_EXCLUDE);
      sway.push({
        px: randRange(rng, 0, Math.PI * 2),
        py: randRange(rng, 0, Math.PI * 2),
        fx: randRange(rng, 1.1, 1.6),
        fy: randRange(rng, 1.6, 2.3),
        start: { x: sr * Math.cos(sa), y: sr * Math.sin(sa) },
      });
    }
    ends.push({ distance, winds, sway });
  }
  return ends;
}

export type HoldState = 'drawing' | 'aiming' | 'timeout';
/** Where in the hold sequence we are, given seconds held. */
export function holdState(held: number): HoldState {
  if (held < DRAW_SECS) return 'drawing';
  if (held < RING_AT + AIM_SECS) return 'aiming';
  return 'timeout';
}
/** 0..1 draw animation progress. */
export function drawFrac(held: number): number {
  return Math.max(0, Math.min(1, held / DRAW_SECS));
}
/** 0..1 fraction of the aim timer elapsed (0 at full draw, 1 at auto-fire). */
export function aimElapsed(held: number): number {
  return Math.max(0, Math.min(1, (held - RING_AT) / AIM_SECS));
}
/** Red timer ring is shown from RING_AT until auto-fire. */
export function ringVisible(held: number): boolean {
  return held >= RING_AT;
}
/** Timer ring radius (px): 2.75x the reticle half-span (~30-40px on phones), capped at 45. */
export function ringRadius(R: number): number {
  return Math.max(24, Math.min(45, (reticleSpan(R) / 2) * 2.75));
}
/** What releasing at this moment does. */
export function releaseOutcome(held: number): 'cancel' | 'fire' {
  return held >= DRAW_SECS ? 'fire' : 'cancel';
}

/**
 * Deterministic reticle sway (tu). `t` = seconds held, `elapsed` = aimElapsed(held):
 * amplitude ramps up as the timer runs out.
 */
export function swayOffset(s: SwaySeed, t: number, elapsed: number): Vec {
  const k = Math.min(1, Math.max(0, elapsed));
  const amp = SWAY_BASE + (SWAY_MAX - SWAY_BASE) * Math.pow(k, 1.4);
  return {
    x: amp * Math.sin(s.fx * t + s.px),
    y: amp * Math.sin(s.fy * t + s.py),
  };
}

/** Wind drift in tu. */
export function windOffset(wind: Wind, distance: number): Vec {
  const m = wind.speed * distance * WIND_K;
  return { x: m * Math.cos(wind.angle), y: m * Math.sin(wind.angle) * WIND_VERT };
}

/** Where the arrow actually lands for a given aim point. */
export function impactPoint(aim: Vec, distance: number, wind: Wind): Vec {
  const w = windOffset(wind, distance);
  return { x: aim.x + w.x, y: aim.y + w.y };
}

/** The aim point that lands dead-centre (the "right answer"). */
export function perfectAim(distance: number, wind: Wind): Vec {
  const w = windOffset(wind, distance);
  return { x: -w.x, y: -w.y };
}

/** Flight time in seconds: ~0.62 at 30m up to ~0.78 at 70m (clamped 0.6-0.8). */
export function flightTime(distance: number): number {
  return Math.max(0.6, Math.min(0.8, 0.5 + distance / 250));
}

// ---- shot camera: dolly forward with the arrow -> hold on the face -> hard cut ------
/** Hold on the close-up after impact. */
export const HOLD_SECS = 1.6;
/** Quick fade/flash on the hard cut back to the far view. */
export const CUT_FLASH_SECS = 0.12;
/** Face width fraction of the screen at the close-up. */
export const CLOSEUP_WIDTH_FRAC = 0.88;
/** Close-up never makes the face taller than this fraction of the screen height (wide desktops). */
export const CLOSEUP_HEIGHT_FRAC = 0.8;
/** Background (sky, hills) grows by scale^BG_PARALLAX relative to the foreground. */
export const BG_PARALLAX = 0.15;

export type ShotStage = 'flight' | 'hold' | 'done';
/** Stage `t` seconds after release, for a flight of `flightDur` seconds. After 'done' the view hard-cuts to far. */
export function shotStage(t: number, flightDur: number): ShotStage {
  if (t < flightDur) return 'flight';
  if (t < flightDur + HOLD_SECS) return 'hold';
  return 'done';
}

/** Foreground scale at which the face fills ~88% of the width (or 80% of the height on wide canvases). */
export function closeScale(R: number, w: number, h: number): number {
  return Math.min(CLOSEUP_WIDTH_FRAC * w, CLOSEUP_HEIGHT_FRAC * h) / (2 * R);
}
/** Mild ease-in-out of the camera's travel down the range, p in 0..1. */
export function dollyEase(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return 0.5 * c + 0.5 * c * c * (3 - 2 * c);
}
/**
 * Apparent target scale as the camera travels toward it: D / (D - travel(p)),
 * with travel chosen so scale(1) === closeS. Slow growth first, fast at the end (1/d).
 */
export function dollyScale(p: number, distance: number, closeS: number): number {
  const travel = distance * (1 - 1 / closeS) * dollyEase(p);
  return distance / (distance - travel);
}
/** 0 (far view) .. 1 (close-up) fraction of the dolly, for fading overlays. */
export function dollyFraction(p: number, distance: number, closeS: number): number {
  return closeS <= 1 ? 0 : Math.max(0, Math.min(1, (dollyScale(p, distance, closeS) - 1) / (closeS - 1)));
}
export interface Affine {
  a: number;
  e: number;
  f: number;
}
/** Where the in-flight arrow sits on screen (fixed for the whole flight): centre, slightly low. */
export const ARROW_SCREEN_Y = 0.56;
export function arrowAnchor(w: number, h: number): Vec {
  return { x: w / 2, y: h * ARROW_SCREEN_Y };
}
/**
 * Chase-camera offset fraction: how far (1 -> 0) the impact point still sits from the arrow
 * on screen. For a camera trailing the arrow, a point the arrow will hit appears offset by
 * (1/dc - 1/d), which with s = Dtot/d gives (1 - s/closeS) / (1 - 1/closeS).
 */
export function chaseOffset(s: number, closeS: number): number {
  return closeS <= 1 ? 0 : Math.max(0, Math.min(1, (1 - s / closeS) / (1 - 1 / closeS)));
}
/**
 * Chase camera that follows the arrow. The arrow is drawn at a fixed spot (arrowAnchor) at a
 * fixed size the whole flight; the world grows around it (perspective, D/(D-travel)) and the
 * impact point slides into the arrow tip, meeting it exactly at p = 1.
 * `impact` is the hit point in far-view screen px (defaults to the target centre).
 * `main` = ground/target/flag; `bg` = sky/hills (scale^0.15 about the horizon). p = 0 is the identity.
 */
export function cameraTransforms(
  p: number,
  distance: number,
  R: number,
  cx: number,
  cy: number,
  hy: number,
  w: number,
  h: number,
  impact: Vec = { x: cx, y: cy },
) {
  const closeS = closeScale(R, w, h);
  const s = dollyScale(p, distance, closeS);
  const k = chaseOffset(s, closeS);
  const A = arrowAnchor(w, h);
  const px = A.x + (impact.x - A.x) * k;
  const py = A.y + (impact.y - A.y) * k;
  const main: Affine = { a: s, e: px - s * impact.x, f: py - s * impact.y };
  const bs = Math.pow(s, BG_PARALLAX);
  // background drifts a little with the camera's sideways/vertical tracking
  const bgShift = (1 - k) * 0.15;
  const bg: Affine = {
    a: bs,
    e: (w / 2) * (1 - bs) + (A.x - impact.x) * bgShift,
    f: hy * (1 - bs) + (A.y - impact.y) * bgShift * 0.5,
  };
  return { main, bg, closeS };
}

// ---- reload bow (slides in from the right after the cut, stays until the player pulls back) ----
export const RELOAD_IN = 0.22;
/** Seconds for the bow to slide away once the player starts pulling back. */
export const BOW_OUT = 0.25;
/** 0 -> 1 ease-out over RELOAD_IN, `u` seconds after the cut, then holds at 1 while ready. */
export function reloadSlide(u: number): number {
  if (u <= 0) return 0;
  if (u >= RELOAD_IN) return 1;
  return 1 - Math.pow(1 - u / RELOAD_IN, 3);
}

export type WindTier = 'low' | 'mid' | 'high';
/** Wind pill colour tier: < 1.5 light, 1.5..3.0 amber, >= 3.0 strong red. */
export function windTier(speed: number): WindTier {
  const s = Math.round(speed * 10) / 10;
  if (s >= 3.0) return 'high';
  if (s >= 1.5) return 'mid';
  return 'low';
}

export interface ShotScore {
  /** 0 (miss) .. 10 */
  ring: number;
}

/** Ring k (10..1) spans radius up to (11 - k) / 10. Boundaries are inclusive (edge scores the higher ring). */
export function scoreShot(p: Vec): ShotScore {
  const r = Math.hypot(p.x, p.y);
  if (r > 1 + EPS) return { ring: 0 };
  const ring = Math.max(1, 10 - Math.max(0, Math.ceil(r * 10 - EPS) - 1));
  return { ring };
}

const GLYPHS = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
/** Compass glyph for the direction the wind blows toward. */
export function windGlyph(angle: number): string {
  const n = Math.round(angle / (Math.PI / 4));
  return GLYPHS[((n % 8) + 8) % 8];
}
