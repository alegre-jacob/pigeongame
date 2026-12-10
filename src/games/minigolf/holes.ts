/**
 * Mini Golf course data. All coordinates live in a fixed logical space of
 * LOGICAL_W x LOGICAL_H units (portrait); the renderer scales it to fit.
 */
import { mulberry32, pick } from '../../core/seed';

export const LOGICAL_W = 400;
export const LOGICAL_H = 700;

export interface Vec {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface Bumper {
  x: number;
  y: number;
  r: number;
}
/** Constant acceleration zone (units/s^2). */
export interface Slope extends Rect {
  ax: number;
  ay: number;
}
/** Rectangle whose centre oscillates sinusoidally around (x, y) by +/-(dx, dy). */
export interface SlideMover {
  kind: 'slide';
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
  period: number;
  phase: number;
}
/** Bar rotating around (x, y). period is seconds per revolution (negative = counter-clockwise). */
export interface SpinMover {
  kind: 'spin';
  x: number;
  y: number;
  len: number;
  thick: number;
  period: number;
  phase: number;
}
export type Mover = SlideMover | SpinMover;
export type Tier = 'easy' | 'medium' | 'hard';

export interface Hole {
  id: string;
  name: string;
  par: number;
  tier: Tier;
  boundary: Vec[];
  tee: Vec;
  cup: Vec;
  walls: Wall[];
  blocks: Rect[];
  bumpers: Bumper[];
  sand: Rect[];
  slopes: Slope[];
  mover?: Mover;
}

const poly = (...pts: number[]): Vec[] => {
  const out: Vec[] = [];
  for (let i = 0; i < pts.length; i += 2) out.push({ x: pts[i], y: pts[i + 1] });
  return out;
};
const box = (x1: number, y1: number, x2: number, y2: number): Vec[] => poly(x1, y1, x2, y1, x2, y2, x1, y2);
const wall = (x1: number, y1: number, x2: number, y2: number): Wall => ({ x1, y1, x2, y2 });

function hole(h: Partial<Hole> & Pick<Hole, 'id' | 'name' | 'par' | 'tier' | 'boundary' | 'tee' | 'cup'>): Hole {
  return { walls: [], blocks: [], bumpers: [], sand: [], slopes: [], ...h };
}

export const EASY: Hole[] = [
  hole({
    id: 'e-fairway',
    name: 'Fairway',
    par: 2,
    tier: 'easy',
    boundary: box(110, 60, 290, 640),
    tee: { x: 200, y: 570 },
    cup: { x: 200, y: 130 },
    bumpers: [{ x: 150, y: 340, r: 14 }],
  }),
  hole({
    id: 'e-lazy-l',
    name: 'Lazy L',
    par: 3,
    tier: 'easy',
    boundary: poly(70, 650, 210, 650, 210, 300, 340, 300, 340, 100, 70, 100),
    tee: { x: 140, y: 580 },
    cup: { x: 290, y: 160 },
  }),
  hole({
    id: 'e-bumper-alley',
    name: 'Bumper Alley',
    par: 2,
    tier: 'easy',
    boundary: box(90, 60, 310, 640),
    tee: { x: 200, y: 580 },
    cup: { x: 200, y: 140 },
    bumpers: [
      { x: 150, y: 350, r: 16 },
      { x: 250, y: 350, r: 16 },
    ],
  }),
  hole({
    id: 'e-sandy',
    name: 'Sandy Stretch',
    par: 3,
    tier: 'easy',
    boundary: box(80, 60, 320, 640),
    tee: { x: 200, y: 580 },
    cup: { x: 200, y: 130 },
    sand: [{ x: 80, y: 330, w: 240, h: 100 }],
  }),
];

export const MEDIUM: Hole[] = [
  hole({
    id: 'm-gatekeeper',
    name: 'Gatekeeper',
    par: 3,
    tier: 'medium',
    boundary: box(70, 60, 330, 640),
    tee: { x: 130, y: 585 },
    cup: { x: 270, y: 120 },
    walls: [wall(70, 470, 270, 470), wall(130, 290, 330, 290)],
  }),
  hole({
    id: 'm-pinball',
    name: 'Pinball',
    par: 3,
    tier: 'medium',
    boundary: box(70, 60, 330, 640),
    tee: { x: 200, y: 590 },
    cup: { x: 200, y: 115 },
    bumpers: [
      { x: 140, y: 440, r: 18 },
      { x: 260, y: 440, r: 18 },
      { x: 200, y: 330, r: 18 },
      { x: 135, y: 215, r: 18 },
      { x: 265, y: 215, r: 18 },
    ],
  }),
  hole({
    id: 'm-valley',
    name: 'Slope Valley',
    par: 3,
    tier: 'medium',
    boundary: box(70, 60, 330, 640),
    tee: { x: 200, y: 585 },
    cup: { x: 130, y: 130 },
    slopes: [{ x: 70, y: 270, w: 260, h: 200, ax: 120, ay: 0 }],
    sand: [{ x: 270, y: 270, w: 60, h: 200 }],
    bumpers: [{ x: 200, y: 200, r: 14 }],
  }),
  hole({
    id: 'm-windmill',
    name: 'Windmill',
    par: 3,
    tier: 'medium',
    boundary: box(90, 60, 310, 640),
    tee: { x: 200, y: 590 },
    cup: { x: 200, y: 115 },
    mover: { kind: 'spin', x: 200, y: 290, len: 130, thick: 12, period: 4, phase: 0 },
  }),
];

export const HARD: Hole[] = [
  hole({
    id: 'h-zigzag',
    name: 'Zig Zag',
    par: 4,
    tier: 'hard',
    boundary: box(100, 60, 300, 640),
    tee: { x: 200, y: 595 },
    cup: { x: 200, y: 105 },
    walls: [wall(100, 510, 240, 510), wall(160, 400, 300, 400), wall(100, 290, 240, 290), wall(160, 180, 300, 180)],
  }),
  hole({
    id: 'h-sliding-doors',
    name: 'Sliding Doors',
    par: 3,
    tier: 'hard',
    boundary: box(70, 60, 330, 640),
    tee: { x: 200, y: 590 },
    cup: { x: 200, y: 110 },
    sand: [{ x: 70, y: 440, w: 130, h: 80 }],
    bumpers: [
      { x: 125, y: 175, r: 16 },
      { x: 275, y: 175, r: 16 },
    ],
    mover: { kind: 'slide', x: 200, y: 330, w: 100, h: 8, dx: 70, dy: 0, period: 3.2, phase: 0 },
  }),
  hole({
    id: 'h-fortress',
    name: 'Fortress',
    par: 4,
    tier: 'hard',
    boundary: box(70, 60, 330, 640),
    tee: { x: 200, y: 595 },
    cup: { x: 200, y: 115 },
    walls: [wall(150, 60, 150, 230), wall(250, 60, 250, 230)],
    bumpers: [
      { x: 105, y: 300, r: 16 },
      { x: 295, y: 300, r: 16 },
    ],
    slopes: [{ x: 70, y: 470, w: 260, h: 90, ax: 0, ay: 80 }],
    mover: { kind: 'spin', x: 200, y: 385, len: 110, thick: 10, period: -3.5, phase: 1 },
  }),
  hole({
    id: 'h-hourglass',
    name: 'Hourglass',
    par: 4,
    tier: 'hard',
    boundary: poly(60, 650, 340, 650, 340, 500, 235, 385, 235, 335, 340, 215, 340, 60, 60, 60, 60, 215, 165, 335, 165, 385, 60, 500),
    tee: { x: 110, y: 595 },
    cup: { x: 290, y: 115 },
    sand: [{ x: 250, y: 560, w: 90, h: 90 }],
    bumpers: [{ x: 120, y: 480, r: 14 }],
    mover: { kind: 'slide', x: 200, y: 210, w: 70, h: 8, dx: 80, dy: 0, period: 3.5, phase: 0.5 },
  }),
];

export const ALL_HOLES: Hole[] = [...EASY, ...MEDIUM, ...HARD];

/** Pick the day's three holes from the seed: 1 easy, 1 medium, 1 hard (in that order). */
export function pickHoles(seed: number): Hole[] {
  const rng = mulberry32(seed);
  return [pick(rng, EASY), pick(rng, MEDIUM), pick(rng, HARD)];
}
