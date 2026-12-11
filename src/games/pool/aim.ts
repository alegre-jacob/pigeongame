import { BALL_R, TABLE_H, TABLE_W } from './physics';

export interface AimResult {
  /** where the cue ball centre ends up at first contact (ghost ball) or at the rail */
  gx: number;
  gy: number;
  hitId: number | null;
  /** unit direction the object ball will travel (only if hitId) */
  ox: number;
  oy: number;
  /** unit tangent direction the cue ball deflects along, and its relative strength 0..1 */
  cx: number;
  cy: number;
  cueKeep: number;
}

/** Ray-cast the cue ball along `angle`: first object ball hit, else the rail. */
export function castAim(cx: number, cy: number, angle: number, balls: { id: number; x: number; y: number }[]): AimResult {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = Infinity;
  let hit: { id: number; x: number; y: number } | null = null;
  const D = 2 * BALL_R;
  for (const b of balls) {
    const fx = cx - b.x;
    const fy = cy - b.y;
    const bb = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - D * D;
    const disc = bb * bb - c;
    if (disc < 0) continue;
    const t = -bb - Math.sqrt(disc);
    if (t > 0 && t < best) {
      best = t;
      hit = b;
    }
  }
  // rail distance
  let tr = Infinity;
  if (dx > 1e-9) tr = Math.min(tr, (TABLE_W - BALL_R - cx) / dx);
  else if (dx < -1e-9) tr = Math.min(tr, (BALL_R - cx) / dx);
  if (dy > 1e-9) tr = Math.min(tr, (TABLE_H - BALL_R - cy) / dy);
  else if (dy < -1e-9) tr = Math.min(tr, (BALL_R - cy) / dy);
  if (hit && best <= tr) {
    const gx = cx + dx * best;
    const gy = cy + dy * best;
    let nx = hit.x - gx;
    let ny = hit.y - gy;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const dot = dx * nx + dy * ny;
    let tx = dx - dot * nx;
    let ty = dy - dot * ny;
    const tl = Math.hypot(tx, ty);
    if (tl > 1e-6) {
      tx /= tl;
      ty /= tl;
    }
    return { gx, gy, hitId: hit.id, ox: nx, oy: ny, cx: tx, cy: ty, cueKeep: Math.min(1, tl) };
  }
  return { gx: cx + dx * tr, gy: cy + dy * tr, hitId: null, ox: 0, oy: 0, cx: 0, cy: 0, cueKeep: 0 };
}
