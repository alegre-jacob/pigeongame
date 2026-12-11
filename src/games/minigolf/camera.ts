/** Camera: centre (cx, cy) in course units plus scale s (pixels per unit). Pure maths, testable. */
import { holeBounds, type Hole } from './holes';

/** Zoomed-in window shown while the ball is at rest (course units). */
export const WINDOW_W = 220;
export const WINDOW_H = 300;
/** Extra margin around the course so the border and shadow stay in view. */
export const PAD = 28;
/** Seconds of whole-hole overview at the start. */
export const INTRO_S = 1.2;
/** Zoom-out amount (0 = window, 1 = whole hole) while the ball rolls. */
export const ROLL_Z = 0.7;
/** Seconds after the ball stops before the camera eases back in. */
export const SETTLE_DELAY = 0.35;
/** Exponential smoothing rates (1/s). */
export const K_SCALE = 5;
export const K_POS = 7;

export interface Cam {
  cx: number;
  cy: number;
  s: number;
}

export function courseBox(h: Hole) {
  const b = holeBounds(h);
  return { minX: b.minX - PAD, minY: b.minY - PAD, maxX: b.maxX + PAD, maxY: b.maxY + PAD };
}

export function scaleRange(h: Hole, W: number, H: number) {
  const b = courseBox(h);
  const sFull = Math.min(W / (b.maxX - b.minX), H / (b.maxY - b.minY));
  const sIn = Math.max(sFull, Math.min(W / WINDOW_W, H / WINDOW_H));
  return { sFull, sIn };
}

const clampAxis = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** Camera for zoom amount z in [0,1] focused on (fx, fy). z=0 window around focus, z=1 whole hole. */
export function targetCam(h: Hole, W: number, H: number, fx: number, fy: number, z: number): Cam {
  const b = courseBox(h);
  const { sFull, sIn } = scaleRange(h, W, H);
  const zz = Math.max(0, Math.min(1, z));
  const s = sIn * Math.pow(sFull / sIn, zz);
  const hw = W / (2 * s);
  const hh = H / (2 * s);
  const mx = (b.minX + b.maxX) / 2;
  const my = (b.minY + b.maxY) / 2;
  return {
    s,
    cx: clampAxis(fx + (mx - fx) * zz, b.minX + hw, b.maxX - hw),
    cy: clampAxis(fy + (my - fy) * zz, b.minY + hh, b.maxY - hh),
  };
}

/** kMul speeds the easing up (the map button uses it for a ~0.35s transition). */
export function stepCam(cam: Cam, t: Cam, dt: number, kMul = 1): Cam {
  const fs = 1 - Math.exp(-K_SCALE * kMul * dt);
  const fp = 1 - Math.exp(-K_POS * kMul * dt);
  return { s: cam.s * Math.pow(t.s / cam.s, fs), cx: cam.cx + (t.cx - cam.cx) * fp, cy: cam.cy + (t.cy - cam.cy) * fp };
}

/** Inverse camera transform: screen pixels to course units. */
export function screenToWorld(cam: Cam, W: number, H: number, px: number, py: number) {
  return { x: (px - W / 2) / cam.s + cam.cx, y: (py - H / 2) / cam.s + cam.cy };
}
