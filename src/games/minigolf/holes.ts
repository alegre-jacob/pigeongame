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
  /** boost: points along the route to the cup (lighter green). slow: points against the route (darker green). */
  kind: 'boost' | 'slow';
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
    slopes: [{ kind: 'slow', x: 240, y: 130, w: 80, h: 80, ax: 0, ay: 70 }],
  }),
  hole({
    id: 'p4-zed-hall',
    name: 'Zed Hall',
    par: 4,
    boundary: poly(100, 40, 330, 40, 360, 70, 360, 400, 120, 400, 120, 560, 200, 560, 200, 680, 70, 680, 40, 650, 40, 320, 280, 320, 280, 190, 100, 190),
    tee: { x: 110, y: 625 },
    cup: { x: 150, y: 100 },
    gears: [{ x: 240, y: 100, r: 29, period: 3, phase: 0 }],
    slopes: [{ kind: 'boost', x: 280, y: 210, w: 80, h: 90, ax: 0, ay: -90 }],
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
    slopes: [{ kind: 'slow', x: 40, y: 300, w: 140, h: 90, ax: 0, ay: 80 }],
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
    blocks: [{ x: 130, y: 240, w: 120, h: 160 }, { x: 240, y: 395, w: 120, h: 30 }],
    gears: [
      { x: 200, y: 170, r: 32, period: 3.2, phase: 0 },
      { x: 305, y: 330, r: 26, period: -3, phase: 0 },
    ],
    slopes: [{ kind: 'boost', x: 40, y: 400, w: 110, h: 100, ax: 0, ay: -70 }],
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
    gears: [{ x: 210, y: 380, r: 20, period: 3, phase: 0 }],
    slopes: [{ kind: 'boost', x: 200, y: 100, w: 100, h: 100, ax: 80, ay: 0 }],

  }),
  hole({
    id: 'p5-pocket-pool',
    name: 'Pocket Pool',
    par: 5,
    boundary: poly(120, 70, 150, 40, 250, 40, 280, 70, 280, 280, 360, 280, 360, 380, 280, 380, 280, 520, 360, 520, 360, 630, 280, 630, 250, 660, 150, 660, 120, 630, 120, 500, 40, 500, 40, 400, 120, 400, 120, 250, 40, 250, 40, 150, 120, 150),
    tee: { x: 200, y: 610 },
    cup: { x: 70, y: 200 },
    gears: [{ x: 200, y: 330, r: 37, period: 3.5, phase: 0 }],
    solids: [tri(160, 520, 18, 0), sq(240, 200, 20, 45), sq(108, 190, 18, 45)],
    walls: [stick(200, 110, 40, 0)],
    slopes: [{ kind: 'slow', x: 120, y: 440, w: 160, h: 60, ax: 70, ay: 0 }],
  }),
  hole({
    id: 'p5-twin-rooms',
    name: 'Twin Rooms',
    par: 5,
    boundary: poly(200, 40, 360, 40, 360, 120, 340, 120, 340, 200, 360, 200, 360, 380, 230, 380, 230, 440, 340, 440, 340, 630, 310, 660, 90, 660, 60, 630, 60, 440, 170, 440, 170, 380, 40, 380, 40, 240, 80, 200, 290, 200, 290, 120, 200, 120),
    tee: { x: 200, y: 610 },
    cup: { x: 275, y: 80 },
    gears: [{ x: 200, y: 520, r: 32, period: 3, phase: 0 }],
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
      { x: 140, y: 260, r: 34, period: 3, phase: 0 },
      { x: 260, y: 260, r: 34, period: -3, phase: 1 },
      { x: 200, y: 470, r: 29, period: 4, phase: 0 },
    ],
    slopes: [{ kind: 'boost', x: 40, y: 580, w: 320, h: 60, ax: 0, ay: -50 }],
  }),
  hole({
    id: 'p5-stairs',
    name: 'Stairs',
    par: 5,
    boundary: poly(40, 660, 40, 580, 100, 580, 100, 460, 160, 460, 160, 340, 220, 340, 220, 220, 280, 220, 280, 40, 360, 40, 390, 70, 390, 220, 330, 220, 330, 340, 270, 340, 270, 460, 210, 460, 210, 580, 150, 580, 150, 660),
    tee: { x: 95, y: 625 },
    cup: { x: 335, y: 120 },
    gears: [{ x: 215, y: 400, r: 23, period: 3, phase: 0 }],
    slopes: [{ kind: 'slow', x: 100, y: 500, w: 110, h: 60, ax: 0, ay: 70 }],
    solids: [sq(250, 280, 20, 45), tri(300, 170, 16, 0)],
    walls: [stick(160, 520, 30, 80)],
  }),
  // ---------------- Big sprawling maps (tee bottom-left, cup top-left) ----------------
  hole({
    id: 'p5-grand-tour',
    name: 'Grand Tour',
    par: 5,
    boundary: poly(70, 40, 360, 40, 360, 340, 120, 340, 120, 480, 360, 480, 360, 640, 240, 640, 240, 930, 210, 960, 40, 960, 40, 800, 160, 800, 160, 640, 40, 640, 40, 200, 280, 200, 280, 140, 40, 140, 40, 70),
    tee: { x: 100, y: 880 },
    cup: { x: 85, y: 95 },
    solids: [tri(195, 860, 16, 0), sq(300, 560, 24, 45), sq(150, 270, 26, 45), tri(230, 295, 18, 0), tri(100, 580, 18, 10)],
    gears: [{ x: 205, y: 560, r: 24, period: 3, phase: 0 }],
    walls: [stick(215, 230, 50, -20), stick(110, 520, 40, 60)],
    slopes: [
      { kind: 'boost', x: 160, y: 660, w: 80, h: 90, ax: 0, ay: -60 },
      { kind: 'slow', x: 40, y: 360, w: 80, h: 80, ax: 0, ay: 70 },
      { kind: 'boost', x: 150, y: 40, w: 110, h: 100, ax: -70, ay: 0 },
    ],
  }),
  hole({
    id: 'p5-switchyard',
    name: 'Switchyard',
    par: 5,
    boundary: poly(70, 120, 260, 120, 260, 300, 140, 300, 140, 500, 350, 500, 380, 530, 380, 890, 200, 890, 200, 900, 70, 900, 40, 870, 40, 740, 200, 740, 200, 810, 260, 810, 260, 580, 140, 580, 40, 580, 40, 150),
    tee: { x: 100, y: 830 },
    cup: { x: 95, y: 175 },
    solids: [tri(150, 775, 16, 0), sq(190, 210, 24, 45), tri(215, 165, 16, 20), sq(320, 780, 24, 30)],
    gears: [{ x: 320, y: 590, r: 24, period: 3.2, phase: 0 }],
    walls: [stick(80, 255, 40, -30)],
    sand: [{ x: 40, y: 740, w: 50, h: 70 }],
    slopes: [
      { kind: 'boost', x: 260, y: 660, w: 120, h: 90, ax: 0, ay: -60 },
      { kind: 'slow', x: 40, y: 340, w: 100, h: 70, ax: 0, ay: 70 },
    ],
    mover: { x: 90, y: 460, w: 40, h: 8, dx: 25, dy: 0, period: 3, phase: 0 },
  }),
  hole({
    id: 'p5-cathedral',
    name: 'Cathedral',
    par: 5,
    boundary: poly(70, 40, 350, 40, 350, 280, 360, 280, 360, 440, 130, 440, 130, 500, 360, 500, 360, 680, 260, 680, 260, 740, 300, 740, 300, 900, 70, 900, 40, 870, 40, 740, 190, 740, 190, 680, 40, 680, 40, 500, 60, 500, 60, 440, 40, 440, 40, 280, 280, 280, 280, 220, 40, 220, 40, 70),
    tee: { x: 90, y: 850 },
    cup: { x: 95, y: 110 },
    blocks: [{ x: 150, y: 335, w: 80, h: 50 }],
    solids: [tri(100, 560, 18, 0), sq(320, 640, 24, 45), sq(290, 360, 18, 30), tri(250, 150, 16, 0)],
    gears: [{ x: 230, y: 590, r: 26, period: 3, phase: 0 }],
    walls: [stick(190, 160, 50, 70), stick(120, 330, 40, 120)],
    sand: [{ x: 200, y: 60, w: 120, h: 100 }],
    slopes: [
      { kind: 'slow', x: 190, y: 690, w: 70, h: 50, ax: 0, ay: 70 },
      { kind: 'boost', x: 60, y: 445, w: 70, h: 55, ax: 0, ay: -60 },
    ],
  }),
  hole({
    id: 'p4-long-haul',
    name: 'Long Haul',
    par: 4,
    boundary: poly(70, 160, 360, 160, 360, 650, 330, 680, 240, 680, 240, 700, 40, 700, 40, 560, 240, 560, 240, 600, 280, 600, 280, 300, 40, 300, 40, 190),
    tee: { x: 90, y: 640 },
    cup: { x: 100, y: 230 },
    solids: [tri(180, 625, 18, 0)],
    gears: [{ x: 215, y: 230, r: 22, period: 3, phase: 0 }],
    walls: [stick(320, 210, 40, 80)],
    slopes: [
      { kind: 'boost', x: 280, y: 400, w: 80, h: 100, ax: 0, ay: -60 },
      { kind: 'slow', x: 130, y: 160, w: 60, h: 140, ax: 70, ay: 0 },
    ],
  }),
];

/** Pick the day's single hole (always par 4 or par 5) from the seed. */
export function pickHole(seed: number): Hole {
  return pick(mulberry32(seed), HOLES);
}
