import { mulberry32, randInt, randRange, shuffle, type Rng } from '../../core/seed';
import { BALL_R, CUSHIONS, POCKETS, TABLE_H, TABLE_W } from './physics';

export type Group = 'solids' | 'stripes';

export interface TableLayout {
  group: Group;
  /** own-group ball numbers on the table (1..7 of them) */
  own: number[];
  /** opponent-group ball numbers (0..7) */
  opp: number[];
  cue: { x: number; y: number };
  /** every object ball including the 8 */
  balls: { id: number; x: number; y: number }[];
}

export const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
export const STRIPES = [9, 10, 11, 12, 13, 14, 15];
export const isOwn = (id: number, g: Group) => (g === 'solids' ? id >= 1 && id <= 7 : id >= 9 && id <= 15);

const MIN_SEP = 2 * BALL_R + 1.4;
const EDGE = 8;
const SEG_CLEAR = BALL_R + 2.5;

function place(rng: Rng, placed: { x: number; y: number }[]): { x: number; y: number } | null {
  for (let tries = 0; tries < 60; tries++) {
    const x = randRange(rng, EDGE, TABLE_W - EDGE);
    const y = randRange(rng, EDGE, TABLE_H - EDGE);
    if (CUSHIONS.some((s) => segDist(x, y, s.ax, s.ay, s.bx, s.by) < SEG_CLEAR)) continue;
    if (POCKETS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r + 2 * BALL_R + 2)) continue;
    if (placed.some((q) => Math.hypot(x - q.x, y - q.y) < MIN_SEP)) continue;
    return { x, y };
  }
  return null;
}

export interface ShotInput {
  cue: { x: number; y: number };
  balls: { id: number; x: number; y: number }[];
  targets: number[];
}

export interface ShotOption {
  id: number;
  pocket: number;
  /** cue-ball angle (radians, atan2 in table coords) */
  angle: number;
  ghost: { x: number; y: number };
  /** cut angle in radians (0 = straight in) */
  cut: number;
  dCue: number;
  dObj: number;
  difficulty: number;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}
export function segSegDist(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  if (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) && ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)) return 0;
  return Math.min(segDist(ax, ay, cx, cy, dx, dy), segDist(bx, by, cx, cy, dx, dy), segDist(cx, cy, ax, ay, bx, by), segDist(dx, dy, ax, ay, bx, by));
}

/** All clean (unobstructed, sane-angle) pot attempts, easiest first. */
export function findShots(inp: ShotInput): ShotOption[] {
  const out: ShotOption[] = [];
  const D = 2 * BALL_R;
  for (const t of inp.balls) {
    if (!inp.targets.includes(t.id)) continue;
    for (let pi = 0; pi < POCKETS.length; pi++) {
      const p = POCKETS[pi];
      let dx = p.x - t.x;
      let dy = p.y - t.y;
      const dObj = Math.hypot(dx, dy);
      if (dObj < 1e-6) continue;
      dx /= dObj;
      dy /= dObj;
      // approach must come through the pocket mouth
      const lim = p.corner ? Math.cos((42 * Math.PI) / 180) : Math.cos((35 * Math.PI) / 180);
      if (dx * p.ax + dy * p.ay < lim) continue;
      const gx = t.x - dx * D;
      const gy = t.y - dy * D;
      if (gx < BALL_R || gx > TABLE_W - BALL_R || gy < BALL_R || gy > TABLE_H - BALL_R) continue;
      let cx = gx - inp.cue.x;
      let cy = gy - inp.cue.y;
      const dCue = Math.hypot(cx, cy);
      if (dCue < 1e-6) continue;
      cx /= dCue;
      cy /= dCue;
      const cos = cx * dx + cy * dy;
      if (cos < Math.cos((72 * Math.PI) / 180)) continue;
      // the path to the mouth must clear every cushion (rails and jaws), so the ball really fits in
      let blocked = CUSHIONS.some((s) => segSegDist(t.x, t.y, p.mx, p.my, s.ax, s.ay, s.bx, s.by) < BALL_R + 0.3);
      for (const o of inp.balls) {
        if (o.id === t.id) continue;
        if (segDist(o.x, o.y, inp.cue.x, inp.cue.y, gx, gy) < D - 0.2) blocked = true;
        else if (segDist(o.x, o.y, t.x, t.y, p.x, p.y) < D - 0.2) blocked = true;
        if (blocked) break;
      }
      if (blocked) continue;
      const cut = Math.acos(Math.min(1, cos));
      const difficulty = dCue * 0.45 + dObj + cut * 80 + (p.corner ? 0 : 12);
      out.push({ id: t.id, pocket: pi, angle: Math.atan2(cy, cx), ghost: { x: gx, y: gy }, cut, dCue, dObj, difficulty });
    }
  }
  return out.sort((a, b) => a.difficulty - b.difficulty);
}

/** A "reasonably makeable" opening shot: moderate cut, not a long way. */
export function isReasonable(s: ShotOption): boolean {
  return s.cut <= (55 * Math.PI) / 180 && s.dCue + s.dObj <= 240;
}

function build(seed: number, salt: number): TableLayout {
  const rng = mulberry32((seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
  const group: Group = rng() < 0.5 ? 'solids' : 'stripes';
  const ownCount = randInt(rng, 1, 7);
  const oppCount = randInt(rng, 0, 7);
  const ownPool = shuffle(rng, group === 'solids' ? SOLIDS : STRIPES);
  const oppPool = shuffle(rng, group === 'solids' ? STRIPES : SOLIDS);
  const own = ownPool.slice(0, ownCount);
  const opp = oppPool.slice(0, oppCount);
  const ids = shuffle(rng, [...own, ...opp, 8]);
  const placed: { x: number; y: number }[] = [];
  const cue = place(rng, placed);
  if (!cue) throw new Error('no room for cue');
  placed.push(cue);
  const balls: TableLayout['balls'] = [];
  for (const id of ids) {
    const p = place(rng, placed);
    if (!p) throw new Error('no room');
    placed.push(p);
    balls.push({ id, x: p.x, y: p.y });
  }
  return { group, own, opp, cue, balls };
}

export function hasMakeableShot(t: TableLayout): boolean {
  return findShots({ cue: t.cue, balls: t.balls, targets: t.own }).some(isReasonable);
}

/** Deterministic daily table: seeded random mid-game position with a guaranteed easy-ish first shot. */
export function generateTable(seed: number): TableLayout {
  let last: TableLayout | null = null;
  for (let salt = 0; salt < 400; salt++) {
    try {
      const t = build(seed, salt);
      last = t;
      if (hasMakeableShot(t)) return t;
    } catch {
      /* try the next salt */
    }
  }
  return last!;
}
