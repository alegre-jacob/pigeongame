/**
 * Mini Golf course data. All coordinates live in a fixed logical space of
 * LOGICAL_W x LOGICAL_H units (portrait); the renderer scales it to fit.
 */
import { mulberry32, pick } from '../../core/seed';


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
export interface Mover {
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
  period: number;
  phase: number;
}
/** Solid yellow gear: a disc that spins (period seconds per turn, negative = counter-clockwise). */
export interface Gear {
  x: number;
  y: number;
  r: number;
  period: number;
  phase: number;
}

export interface Hole {
  id: string;
  name: string;
  par: number;
  boundary: Vec[];
  tee: Vec;
  cup: Vec;
  /** Thin angled wall pieces (sticks). */
  walls: Wall[];
  blocks: Rect[];
  /** Solid convex polygons (squares, triangles, rotated). */
  solids: Vec[][];
  gears: Gear[];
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

function hole(h: Partial<Hole> & Pick<Hole, 'id' | 'name' | 'par' | 'boundary' | 'tee' | 'cup'>): Hole {
  return { walls: [], blocks: [], solids: [], gears: [], bumpers: [], sand: [], slopes: [], ...h };
}

const rotPts = (cx: number, cy: number, pts: [number, number][], deg: number): Vec[] => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c }));
};
/** Square of side `s` centred at (cx, cy), rotated `deg`. */
export const sq = (cx: number, cy: number, s: number, deg = 0): Vec[] =>
  rotPts(cx, cy, [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]], deg);
/** Triangle with circumradius `r` centred at (cx, cy), rotated `deg`. */
export const tri = (cx: number, cy: number, r: number, deg = 0): Vec[] =>
  rotPts(cx, cy, [[0, -r], [r * 0.866, r * 0.5], [-r * 0.866, r * 0.5]], deg);
/** Thin stick of length `len` centred at (cx, cy) at angle `deg`. */
export const stick = (cx: number, cy: number, len: number, deg: number): Wall => {
  const a = (deg * Math.PI) / 180;
  const hx = (Math.cos(a) * len) / 2;
  const hy = (Math.sin(a) * len) / 2;
  return { x1: cx - hx, y1: cy - hy, x2: cx + hx, y2: cy + hy };
};

/** Bounding box of a hole's boundary. */
export function holeBounds(h: Hole) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of h.boundary) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

export const HOLES: Hole[] = [
  // ---------------- Par 4 ----------------
  hole({
    id: 'p4-notch-row',
    name: 'Notch Row',
    par: 4,
    boundary: poly(200, 40, 330, 40, 360, 70, 360, 120, 320, 120, 320, 340, 180, 340, 180, 480, 240, 480, 240, 620, 70, 620, 40, 590, 40, 480, 100, 480, 100, 340, 40, 340, 40, 220, 240, 220, 240, 120, 200, 120),
    tee: { x: 140, y: 570 },
    cup: { x: 290, y: 85 },
    solids: [sq(110, 285, 22, 45)],
    walls: [stick(205, 275, 46, 70)],
    sand: [{ x: 180, y: 500, w: 60, h: 120 }],
    slopes: [{ x: 240, y: 130, w: 80, h: 80, ax: 0, ay: 70 }],
  }),
  hole({
    id: 'p4-zed-hall',
    name: 'Zed Hall',
    par: 4,
    boundary: poly(100, 40, 330, 40, 360, 70, 360, 400, 120, 400, 120, 560, 200, 560, 200, 680, 70, 680, 40, 650, 40, 320, 280, 320, 280, 190, 100, 190),
    tee: { x: 110, y: 625 },
    cup: { x: 150, y: 100 },
    gears: [{ x: 240, y: 100, r: 34, period: 3, phase: 0 }],
    slopes: [{ x: 280, y: 210, w: 80, h: 90, ax: 0, ay: -90 }],
    solids: [tri(170, 625, 18, 0)],
    walls: [stick(220, 335, 36, 90)],
  }),
  hole({
    id: 'p4-crossroads',
    name: 'Crossroads',
    par: 4,
    boundary: poly(150, 40, 250, 40, 280, 70, 280, 140, 240, 140, 240, 300, 360, 300, 360, 380, 240, 380, 240, 540, 300, 540, 300, 630, 270, 660, 130, 660, 100, 630, 100, 540, 160, 540, 160, 380, 40, 380, 40, 300, 160, 300, 160, 140, 120, 140, 120, 70),
    tee: { x: 200, y: 610 },
    cup: { x: 330, y: 340 },
    solids: [sq(185, 470, 24, 30), tri(200, 215, 18, 0), sq(295, 355, 22, 45)],
    sand: [{ x: 40, y: 300, w: 80, h: 80 }],
    walls: [stick(200, 95, 40, 0), stick(262, 318, 36, 90)],
  }),
  hole({
    id: 'p4-boot-camp',
    name: 'Boot Camp',
    par: 4,
    boundary: poly(80, 60, 180, 60, 180, 490, 210, 520, 360, 520, 360, 600, 320, 640, 40, 640, 40, 100),
    tee: { x: 310, y: 570 },
    cup: { x: 110, y: 110 },
    slopes: [{ x: 40, y: 300, w: 140, h: 90, ax: 0, ay: 80 }],
    sand: [{ x: 200, y: 530, w: 80, h: 110 }],
    solids: [tri(110, 450, 22, 20)],
    mover: { x: 110, y: 220, w: 60, h: 8, dx: 35, dy: 0, period: 3, phase: 0 },
  }),
  hole({
    id: 'p4-courtyard',
    name: 'Courtyard',
    par: 4,
    boundary: poly(80, 100, 320, 100, 360, 140, 360, 520, 320, 560, 80, 560, 40, 520, 40, 140),
    tee: { x: 90, y: 515 },
    cup: { x: 310, y: 150 },
    blocks: [{ x: 130, y: 240, w: 120, h: 160 }],
    gears: [
      { x: 200, y: 170, r: 38, period: 3.2, phase: 0 },
      { x: 305, y: 330, r: 30, period: -3, phase: 0 },
    ],
    slopes: [{ x: 40, y: 400, w: 110, h: 100, ax: 0, ay: -70 }],
    sand: [{ x: 160, y: 470, w: 120, h: 90 }],
    solids: [tri(85, 330, 16, 0), sq(210, 480, 22, 45)],
    walls: [stick(255, 135, 70, 90), stick(322, 208, 70, 0)],
  }),
  // ---------------- Par 5 ----------------
  hole({
    id: 'p5-long-snake',
    name: 'Long Snake',
    par: 5,
    boundary: poly(70, 660, 360, 660, 360, 330, 120, 330, 120, 200, 360, 200, 360, 130, 330, 100, 40, 100, 40, 430, 290, 430, 290, 560, 40, 560, 40, 630),
    tee: { x: 90, y: 610 },
    cup: { x: 310, y: 150 },
    gears: [{ x: 210, y: 380, r: 24, period: 3, phase: 0 }],
    slopes: [{ x: 200, y: 100, w: 100, h: 100, ax: 80, ay: 0 }],

  }),
  hole({
    id: 'p5-pocket-pool',
    name: 'Pocket Pool',
    par: 5,
    boundary: poly(120, 70, 150, 40, 250, 40, 280, 70, 280, 280, 360, 280, 360, 380, 280, 380, 280, 520, 360, 520, 360, 630, 280, 630, 250, 660, 150, 660, 120, 630, 120, 500, 40, 500, 40, 400, 120, 400, 120, 250, 40, 250, 40, 150, 120, 150),
    tee: { x: 200, y: 610 },
    cup: { x: 70, y: 200 },
    gears: [{ x: 200, y: 330, r: 44, period: 3.5, phase: 0 }],
    solids: [tri(160, 520, 18, 0), sq(240, 200, 20, 45), sq(108, 190, 18, 45)],
    walls: [stick(200, 110, 40, 0)],
    slopes: [{ x: 120, y: 440, w: 160, h: 60, ax: 70, ay: 0 }],
  }),
  hole({
    id: 'p5-twin-rooms',
    name: 'Twin Rooms',
    par: 5,
    boundary: poly(200, 40, 360, 40, 360, 120, 340, 120, 340, 200, 360, 200, 360, 380, 230, 380, 230, 440, 340, 440, 340, 630, 310, 660, 90, 660, 60, 630, 60, 440, 170, 440, 170, 380, 40, 380, 40, 240, 80, 200, 290, 200, 290, 120, 200, 120),
    tee: { x: 200, y: 610 },
    cup: { x: 275, y: 80 },
    gears: [{ x: 200, y: 520, r: 38, period: 3, phase: 0 }],
    solids: [tri(120, 300, 22, 0), sq(260, 290, 22, 30)],
    walls: [stick(160, 250, 40, 20)],
    sand: [{ x: 60, y: 520, w: 80, h: 140 }],
  }),
  hole({
    id: 'p5-gear-garden',
    name: 'Gear Garden',
    par: 5,
    boundary: poly(120, 40, 280, 40, 360, 120, 360, 360, 300, 420, 300, 520, 360, 580, 360, 660, 40, 660, 40, 580, 100, 520, 100, 420, 40, 360, 40, 120),
    tee: { x: 200, y: 610 },
    cup: { x: 300, y: 100 },
    solids: [tri(200, 175, 24, 0), sq(62, 235, 30, 20)],
    walls: [stick(262, 115, 60, 90), stick(312, 160, 70, 0)],
    gears: [
      { x: 140, y: 260, r: 40, period: 3, phase: 0 },
      { x: 260, y: 260, r: 40, period: -3, phase: 1 },
      { x: 200, y: 470, r: 34, period: 4, phase: 0 },
    ],
    slopes: [{ x: 40, y: 580, w: 320, h: 60, ax: 0, ay: -50 }],
  }),
  hole({
    id: 'p5-stairs',
    name: 'Stairs',
    par: 5,
    boundary: poly(40, 660, 40, 580, 100, 580, 100, 460, 160, 460, 160, 340, 220, 340, 220, 220, 280, 220, 280, 40, 360, 40, 390, 70, 390, 220, 330, 220, 330, 340, 270, 340, 270, 460, 210, 460, 210, 580, 150, 580, 150, 660),
    tee: { x: 95, y: 625 },
    cup: { x: 335, y: 120 },
    gears: [{ x: 215, y: 400, r: 27, period: 3, phase: 0 }],
    slopes: [{ x: 100, y: 500, w: 110, h: 60, ax: 0, ay: 70 }],
    solids: [sq(250, 280, 20, 45), tri(300, 170, 16, 0)],
    walls: [stick(190, 600, 30, 80)],
  }),
];

/** Pick the day's single hole (always par 4 or par 5) from the seed. */
export function pickHole(seed: number): Hole {
  return pick(mulberry32(seed), HOLES);
}
