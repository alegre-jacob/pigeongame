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

export interface Hole {
  id: string;
  name: string;
  par: number;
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

function hole(h: Partial<Hole> & Pick<Hole, 'id' | 'name' | 'par' | 'boundary' | 'tee' | 'cup'>): Hole {
  return { walls: [], blocks: [], bumpers: [], sand: [], slopes: [], ...h };
}

export const HOLES: Hole[] = [
  // ---- Par 4 ----
  hole({
    id: 'p4-switchback',
    name: 'Switchback',
    par: 4,
    boundary: box(50, 60, 350, 640),
    tee: { x: 100, y: 590 },
    cup: { x: 300, y: 130 },
    walls: [wall(50, 470, 270, 470), wall(130, 300, 350, 300)],
    sand: [{ x: 50, y: 190, w: 110, h: 110 }],
    bumpers: [{ x: 220, y: 200, r: 14 }],
  }),
  hole({
    id: 'p4-dogleg',
    name: 'Dogleg Right',
    par: 4,
    boundary: poly(60, 650, 180, 650, 180, 330, 340, 330, 340, 80, 60, 80),
    tee: { x: 120, y: 600 },
    cup: { x: 300, y: 135 },
    sand: [{ x: 250, y: 250, w: 90, h: 80 }],
    bumpers: [{ x: 230, y: 200, r: 16 }],
  }),
  hole({
    id: 'p4-slope-run',
    name: 'Slope Run',
    par: 4,
    boundary: box(120, 50, 280, 650),
    tee: { x: 170, y: 610 },
    cup: { x: 150, y: 100 },
    walls: [wall(120, 300, 210, 300), wall(190, 190, 280, 190)],
    slopes: [{ x: 120, y: 350, w: 160, h: 150, ax: 100, ay: 0 }],
    sand: [{ x: 230, y: 350, w: 50, h: 150 }],
  }),
  hole({
    id: 'p4-windmill-run',
    name: 'Windmill Run',
    par: 4,
    boundary: box(80, 50, 320, 650),
    tee: { x: 200, y: 600 },
    cup: { x: 130, y: 110 },
    walls: [wall(80, 300, 240, 300)],
    mover: { kind: 'spin', x: 200, y: 470, len: 140, thick: 12, period: 4, phase: 0 },
  }),
  hole({
    id: 'p4-slider-alley',
    name: 'Slider Alley',
    par: 4,
    boundary: box(100, 50, 300, 650),
    tee: { x: 250, y: 600 },
    cup: { x: 150, y: 100 },
    walls: [wall(100, 330, 210, 330)],
    sand: [{ x: 100, y: 540, w: 100, h: 110 }],
    bumpers: [{ x: 230, y: 200, r: 14 }],
    mover: { kind: 'slide', x: 200, y: 450, w: 80, h: 8, dx: 55, dy: 0, period: 3, phase: 0 },
  }),
  // ---- Par 5 ----
  hole({
    id: 'p5-grand-zigzag',
    name: 'Grand Zigzag',
    par: 5,
    boundary: box(60, 40, 340, 660),
    tee: { x: 110, y: 605 },
    cup: { x: 250, y: 105 },
    walls: [wall(60, 540, 255, 540), wall(145, 420, 340, 420), wall(60, 300, 255, 300), wall(145, 180, 340, 180)],
    sand: [{ x: 200, y: 430, w: 140, h: 110 }],
  }),
  hole({
    id: 'p5-hourglass',
    name: 'Hourglass',
    par: 5,
    boundary: poly(50, 660, 350, 660, 350, 520, 240, 410, 240, 330, 350, 220, 350, 50, 50, 50, 50, 220, 160, 330, 160, 410, 50, 520),
    tee: { x: 100, y: 610 },
    cup: { x: 300, y: 100 },
    sand: [{ x: 260, y: 580, w: 90, h: 80 }],
    bumpers: [{ x: 120, y: 555, r: 14 }],
    mover: { kind: 'spin', x: 200, y: 150, len: 110, thick: 10, period: 3.5, phase: 0.5 },
  }),
  hole({
    id: 'p5-fortress',
    name: 'Fortress Siege',
    par: 5,
    boundary: box(60, 40, 340, 660),
    tee: { x: 100, y: 625 },
    cup: { x: 200, y: 110 },
    walls: [wall(150, 40, 150, 200), wall(250, 40, 250, 200), wall(60, 430, 250, 430)],
    bumpers: [
      { x: 95, y: 250, r: 14 },
      { x: 305, y: 250, r: 14 },
    ],
    slopes: [{ x: 60, y: 500, w: 280, h: 100, ax: 0, ay: 70 }],
    mover: { kind: 'spin', x: 200, y: 330, len: 100, thick: 10, period: -3.5, phase: 1 },
  }),
  hole({
    id: 'p5-island',
    name: 'Island Green',
    par: 5,
    boundary: box(50, 40, 350, 660),
    tee: { x: 100, y: 600 },
    cup: { x: 200, y: 150 },
    walls: [
      wall(130, 80, 270, 80),
      wall(130, 80, 130, 230),
      wall(270, 80, 270, 230),
      wall(130, 230, 160, 230),
      wall(240, 230, 270, 230),
      wall(50, 500, 250, 500),
    ],
    sand: [
      { x: 50, y: 40, w: 80, h: 260 },
      { x: 270, y: 40, w: 80, h: 260 },
      { x: 130, y: 235, w: 140, h: 65 },
      { x: 250, y: 550, w: 100, h: 110 },
    ],
    bumpers: [
      { x: 110, y: 380, r: 16 },
      { x: 290, y: 380, r: 16 },
    ],
  }),
  hole({
    id: 'p5-serpentine',
    name: 'Serpentine',
    par: 5,
    boundary: poly(50, 650, 350, 650, 350, 360, 150, 360, 150, 260, 350, 260, 350, 150, 50, 150, 50, 470, 250, 470, 250, 540, 50, 540),
    tee: { x: 90, y: 595 },
    cup: { x: 310, y: 205 },
    sand: [{ x: 50, y: 150, w: 90, h: 110 }],
    mover: { kind: 'spin', x: 200, y: 415, len: 80, thick: 10, period: 3, phase: 0 },
  }),
];

/** Pick the day's single hole (always par 4 or par 5) from the seed. */
export function pickHole(seed: number): Hole {
  return pick(mulberry32(seed), HOLES);
}
