/** Canvas drawing for Basketball. Pure view code: everything arrives via a View. */
import { roundRect, theme } from '../../core/theme';
import { BALL_R, BALL_Y0, BOARD_BOTTOM, BOARD_TOP, BOARD_W, FADE_SECS, HOOP_Y, HOOP_Z, LINGER_SECS, NET_DEPTH, POLE_R, POLE_TOP, POLE_Z, RIM_R, WALL_Z, startRot, boardZ } from './sim';
import type { Ball, Game, Vec3 } from './sim';

const C = theme.color;
const FONT = theme.font.display;
const INK = C.ink;
const TAU = Math.PI * 2;
const ORANGE = '#FF8A3D';
const WALL_BASE = '#6CB0E6';
const BRICKS = ['#8CC8F7', '#82C0F2', '#94CEFA'];
const FLOOR = '#F6DDA8';
const FLOOR_LINE = '#E8C98C';
const PANEL = '#262C55';

// ---- camera: fixed, low and wide, looking at a small far hoop ----
const CAM = { y: 1.23, z: -2.6 };
const F0 = 560; // focal length at the 360x640 design size
const CY0 = 357; // screen y of the horizon at design size

export interface Cam {
  s: number;
  f: number;
  cx: number;
  cy0: number;
  ox: number;
  pw: number;
  ph: number;
  w: number;
  h: number;
  camX: number;
}
export function makeCam(w: number, h: number, camX = 0): Cam {
  const pw = Math.min(w, h * 0.64);
  const s = Math.min(pw / 360, h / 640);
  const oy = (h - 640 * s) / 2;
  return { s, f: F0 * s, cx: w / 2, cy0: oy + CY0 * s, ox: (w - pw) / 2, pw, ph: h, w, h, camX };
}
export interface P2 {
  x: number;
  y: number;
  k: number;
}
export function project(c: Cam, x: number, y: number, z: number): P2 {
  const k = c.f / (z - CAM.z);
  return { x: c.cx + (x - c.camX) * k, y: c.cy0 - (y - CAM.y) * k, k };
}
export const ballScreen = (c: Cam, x: number, y: number, z: number) => {
  const p = project(c, x, y, z);
  return { x: p.x, y: p.y, r: BALL_R * p.k };
};

// ---- view state ----
export interface FX {
  bgKey: string;
  bg: HTMLCanvasElement | null;
}
export const createFX = (): FX => ({ bgKey: '', bg: null });

export interface View {
  game: Game;
  fx: FX;
  cam: Cam;
  /** Finger drag offset of the resting ball, in px. */
  drag: { active: boolean; dx: number; dy: number };
  hint: boolean;
  t: number;
}

const fillStroke = (ctx: CanvasRenderingContext2D, fill: string, lw = 3) => {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
};

function quad(ctx: CanvasRenderingContext2D, pts: P2[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function groundPoly(ctx: CanvasRenderingContext2D, cam: Cam, pts: [number, number][]) {
  ctx.beginPath();
  pts.forEach(([x, z], i) => {
    const p = project(cam, x, 0, z);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
}

// ---- static layer (wall, floor, pole, scoreboard frame): rendered once per size ----
const SB = { y: HOOP_Y + 1.75, w: 2.3, h: 0.78 };
function scoreboardRect(cam: Cam) {
  const c = project(cam, 0, SB.y, WALL_Z);
  const w = SB.w * c.k;
  const h = SB.h * c.k;
  return { x: c.x - w / 2, y: c.y - h / 2, w, h, k: c.k };
}

function drawStatic(ctx: CanvasRenderingContext2D, cam: Cam) {
  const { w, h, s } = cam;
  const wallY = project(cam, 0, 0, WALL_Z).y;
  // wall: soft tiled bricks
  ctx.fillStyle = WALL_BASE;
  ctx.fillRect(0, 0, w, wallY);
  const kw = project(cam, 0, 0, WALL_Z).k;
  const bw = 0.62 * kw;
  const bh = 0.28 * kw;
  const rows = Math.ceil(wallY / bh) + 1;
  for (let j = 0; j < rows; j++) {
    const y = wallY - (j + 1) * bh;
    const off = (j % 2) * bw * 0.5 - bw;
    for (let x = off; x < w; x += bw) {
      ctx.fillStyle = BRICKS[(((j * 7 + Math.round((x - off) / bw) * 13) % 3) + 3) % 3];
      roundRect(ctx, x + 1, y + 1, bw - 2, bh - 2, 2.5 * s);
      ctx.fill();
    }
  }
  // baseboard
  ctx.fillStyle = C.grape;
  ctx.fillRect(0, wallY - 0.3 * kw, w, 0.3 * kw);
  ctx.fillStyle = INK;
  ctx.fillRect(0, wallY - 0.3 * kw - 1.5, w, 3);
  // floor
  ctx.fillStyle = FLOOR;
  ctx.fillRect(0, wallY, w, h - wallY);
  ctx.strokeStyle = FLOOR_LINE;
  ctx.lineWidth = 2;
  for (let x = -8; x <= 8; x++) {
    const a = project(cam, x * 0.8, 0, WALL_Z);
    const b = project(cam, x * 0.8, 0, -2.4);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // key (paint)
  const keyNear = HOOP_Z - 4.8;
  groundPoly(ctx, cam, [[-2, WALL_Z], [2, WALL_Z], [2, keyNear], [-2, keyNear]]);
  ctx.fillStyle = 'rgba(255,107,91,0.55)';
  ctx.fill();
  const lines = () => {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // key outline + free-throw line
    groundPoly(ctx, cam, [[-2, WALL_Z], [-2, keyNear], [2, keyNear], [2, WALL_Z]]);
    ctx.stroke();
    // free-throw circle (near half)
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI;
      const p = project(cam, Math.cos(a) * 1.8, 0, keyNear - Math.sin(a) * 1.8);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    // big three-point arc
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI;
      const p = project(cam, Math.cos(a) * 7.2, 0, HOOP_Z - Math.sin(a) * 7.2);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  };
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5 * s;
  lines();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2 * s;
  lines();
  // wall / floor seam
  ctx.fillStyle = INK;
  ctx.fillRect(0, wallY - 1, w, 3);

  // pole: reflection, base shadow, pole
  const base = project(cam, 0, 0, POLE_Z);
  const top = project(cam, 0, POLE_TOP, POLE_Z);
  const g = ctx.createLinearGradient(0, base.y, 0, Math.min(h, base.y + 150 * s));
  g.addColorStop(0, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(base.x - POLE_R * base.k, base.y, POLE_R * 2 * base.k, 150 * s);
  ctx.fillStyle = 'rgba(31,37,68,0.18)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, 0.45 * base.k, 0.14 * base.k, 0, 0, TAU);
  ctx.fill();
  const pw = POLE_R * 2 * base.k;
  roundRect(ctx, base.x - pw / 2 - 1.5, top.y, pw + 3, base.y - top.y, 3);
  fillStroke(ctx, '#FFFFFF', 2.5 * s);

  // scoreboard frame (digits are drawn live)
  const r = scoreboardRect(cam);
  ctx.fillStyle = 'rgba(31,37,68,0.22)';
  roundRect(ctx, r.x, r.y + 5 * s, r.w, r.h, 9 * s);
  ctx.fill();
  roundRect(ctx, r.x, r.y, r.w, r.h, 9 * s);
  fillStroke(ctx, PANEL, 3.5 * s);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(r.x + r.w / 2, r.y + r.h * 0.18);
  ctx.lineTo(r.x + r.w / 2, r.y + r.h * 0.82);
  ctx.stroke();
  ctx.fillStyle = 'rgba(200,205,235,0.7)';
  ctx.font = `700 ${7.5 * s}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BASKETS', r.x + r.w * 0.27, r.y + r.h * 0.2);
  ctx.fillText('TIME', r.x + r.w * 0.73, r.y + r.h * 0.2);
}

function drawScoreboard(ctx: CanvasRenderingContext2D, v: View) {
  const r = scoreboardRect(v.cam);
  const size = r.h * 0.5;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.sun;
  ctx.fillText(String(v.game.baskets), r.x + r.w * 0.27, r.y + r.h * 0.6);
  ctx.fillStyle = C.coral;
  ctx.fillText(String(Math.ceil(v.game.timeLeft - 1e-6)), r.x + r.w * 0.73, r.y + r.h * 0.6);
}

// ---- hoop ----
/** Hoop pose with a quick vertical rattle after rim contact. */
function shaken(game: Game): Vec3 {
  const a = game.rimShake * 0.04 * Math.sin(game.rimT * 55);
  return { x: game.hoop.x, y: game.hoop.y + a, z: game.hoop.z };
}

function drawBoard(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const hp = shaken(game);
  const zb = boardZ(hp);
  const x0 = hp.x - BOARD_W / 2;
  const x1 = hp.x + BOARD_W / 2;
  const y0 = hp.y + BOARD_BOTTOM;
  const y1 = hp.y + BOARD_TOP;
  const corners = (a: number, b: number, c: number, d: number) => [
    project(cam, a, d, zb),
    project(cam, b, d, zb),
    project(cam, b, c, zb),
    project(cam, a, c, zb),
  ];
  const s = cam.s;
  ctx.save();
  ctx.translate(0, 4 * s);
  quad(ctx, corners(x0, x1, y0, y1));
  ctx.fillStyle = 'rgba(31,37,68,0.2)';
  ctx.fill();
  ctx.restore();
  quad(ctx, corners(x0, x1, y0, y1));
  fillStroke(ctx, '#FFFFFF', 3.5 * s);
  quad(ctx, corners(hp.x - 0.33, hp.x + 0.33, hp.y - 0.02, hp.y + 0.5));
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = C.coral;
  ctx.stroke();
}

function ringPts(cam: Cam, hp: Vec3, from: number, to: number, n = 16): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    out.push(project(cam, hp.x + Math.cos(a) * RIM_R, hp.y, hp.z + Math.sin(a) * RIM_R));
  }
  return out;
}
function strokePts(ctx: CanvasRenderingContext2D, pts: P2[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}
/** Rim half: far = the side away from the camera, near = in front. */
function drawRimHalf(ctx: CanvasRenderingContext2D, v: View, far: boolean) {
  const { cam, game } = v;
  const hp = shaken(game);
  const pts = far ? ringPts(cam, hp, 0, Math.PI) : ringPts(cam, hp, Math.PI, TAU);
  const w = 4.5 * cam.s;
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 3.5;
  strokePts(ctx, pts);
  ctx.strokeStyle = C.coral;
  ctx.lineWidth = w;
  strokePts(ctx, pts);
}

function drawBracket(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const hp = shaken(game);
  const a = project(cam, hp.x, hp.y, hp.z + RIM_R);
  const b = project(cam, hp.x, hp.y - 0.04, boardZ(hp));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6 * cam.s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = '#B8BED6';
  ctx.lineWidth = 2.5 * cam.s;
  ctx.stroke();
}

function drawNet(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const hp = shaken(game);
  const SEG = 10;
  const ROWS = 4;
  const sway = game.netSway * Math.sin(game.netT * 16) * Math.exp(-game.netT * 1.2);
  const grid: P2[][] = [];
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS;
    const rad = RIM_R * (1 - 0.38 * t);
    const row: P2[] = [];
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * TAU + 0.3;
      const off = sway * 0.16 * t * t;
      row.push(project(cam, hp.x + Math.cos(a) * rad + off, hp.y - NET_DEPTH * t * (1 - game.netSway * 0.1 * (1 - t)), hp.z + Math.sin(a) * rad));
    }
    grid.push(row);
  }
  ctx.lineCap = 'round';
  const draw = (col: string, lw: number) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < SEG; i++) {
      for (let r = 0; r <= ROWS; r++) {
        const p = grid[r][(i + (r % 2)) % SEG];
        if (r === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
    }
    for (let r = 1; r <= ROWS; r++) {
      for (let i = 0; i <= SEG; i++) {
        const p = grid[r][i % SEG];
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
  };
  draw(INK, 3 * cam.s);
  draw('#FFFFFF', 1.3 * cam.s);
}

// ---- balls ----
const READY_ROT = startRot(0.3);
/** Seam curves in ball-local coordinates: two great circles and two small "C" circles. */
const SEAMS: number[][] = (() => {
  const N = 18;
  const curves: number[][] = [[], [], [], []];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    curves[0].push(ca, 0, sa);
    curves[1].push(0, ca, sa);
    const sp = Math.sin(1.0);
    const cp = Math.cos(1.0);
    curves[2].push(sp * ca, sp * sa, cp);
    curves[3].push(sp * ca, sp * sa, -cp);
  }
  return curves;
})();

interface BallDraw {
  b: Ball;
  rot: number[];
  alpha: number;
  scale: number;
  resting: boolean;
}

function drawShadow(ctx: CanvasRenderingContext2D, cam: Cam, d: BallDraw) {
  const b = d.b;
  const sp = project(cam, b.x, 0, b.z);
  const hgt = Math.max(0, b.y - BALL_R);
  const a = (0.28 / (1 + hgt * 0.5)) * d.alpha;
  ctx.fillStyle = `rgba(31,37,68,${a.toFixed(3)})`;
  const rx = BALL_R * sp.k * d.scale * (1 + Math.min(hgt, 3) * 0.08);
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y, rx, rx * 0.34, 0, 0, TAU);
  ctx.fill();
}

function drawBall(ctx: CanvasRenderingContext2D, v: View, d: BallDraw) {
  const { cam } = v;
  const b = d.b;
  const p = project(cam, b.x, b.y, b.z);
  let x = p.x;
  let y = p.y;
  if (d.resting && v.drag.active) {
    x += v.drag.dx;
    y += v.drag.dy;
  }
  const r = BALL_R * p.k * d.scale;
  if (r < 1) return;
  if (y + r < 0 || x + r < 0 || x - r > cam.w) return;
  ctx.save();
  ctx.globalAlpha = d.alpha;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = ORANGE;
  ctx.fill();
  // shade (lower-right crescent)
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(214,92,24,0.5)';
  ctx.beginPath();
  ctx.arc(r * 0.34, r * 0.4, r * 1.2, 0, TAU);
  ctx.arc(0, 0, r, 0, TAU, true);
  ctx.fill('evenodd');
  ctx.restore();
  // spinning seams: project each curve through the ball's orientation, keep the camera-facing half
  const R = d.rot;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, Math.min(2.6, r * 0.09));
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const c of SEAMS) {
    let pen = false;
    for (let i = 0; i < c.length; i += 3) {
      const px = c[i];
      const py = c[i + 1];
      const pz = c[i + 2];
      const vz = R[6] * px + R[7] * py + R[8] * pz;
      if (vz > 0.04) {
        pen = false;
        continue;
      }
      const sx = (R[0] * px + R[1] * py + R[2] * pz) * r;
      const sy = -(R[3] * px + R[4] * py + R[5] * pz) * r;
      if (pen) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
      pen = true;
    }
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.lineWidth = Math.max(1.5, Math.min(3, r * 0.11));
  ctx.stroke();
  if (r > 7) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.2, r * 0.11, -0.7, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, alpha = 1, rot = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.22);
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Subtle, text-free hint before the first shot: pulsing chevrons from the ball toward the hoop. */
function drawHint(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const s = cam.s;
  const b = project(cam, game.startX, BALL_Y0, game.startZ);
  const h = project(cam, game.hoop.x, game.hoop.y, game.hoop.z);
  const dx = h.x - b.x;
  const dy = h.y - b.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const ang = Math.atan2(ux, -uy);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const ph = (v.t * 1.1 - i * 0.18) % 1;
    const d = 62 * s + ((ph + 1) % 1) * 90 * s + i * 0;
    const px = b.x + ux * d;
    const py = b.y + uy * d;
    ctx.globalAlpha = Math.sin(((ph + 1) % 1) * Math.PI) * 0.7;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-10 * s, 5 * s);
    ctx.lineTo(0, -5 * s);
    ctx.lineTo(10 * s, 5 * s);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7 * s;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3.5 * s;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawTimeCard(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const s = cam.s;
  const t = Math.min(1, game.phaseT / 0.25);
  const pop = 1 - Math.pow(1 - t, 3);
  const cw = 230 * s;
  const ch = 130 * s;
  const cy = cam.cy0 + 70 * s;
  ctx.save();
  ctx.fillStyle = `rgba(31,37,68,${0.35 * pop})`;
  ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.translate(cam.cx, cy);
  ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  ctx.globalAlpha = pop;
  roundRect(ctx, -cw / 2, -ch / 2 + 6 * s, cw, ch, 24 * s);
  ctx.fillStyle = 'rgba(31,37,68,0.3)';
  ctx.fill();
  roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 24 * s);
  fillStroke(ctx, C.sun, 4);
  ctx.restore();
  drawText(ctx, 'Time!', cam.cx, cy - 22 * s, 54 * s, '#fff', pop, -0.04);
  drawText(ctx, `${game.baskets} basket${game.baskets === 1 ? '' : 's'}`, cam.cx, cy + 30 * s, 24 * s, '#fff', pop);
}

export function render(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game, fx } = v;
  const { w, h } = cam;
  const dpr = ctx.getTransform().a || 1;

  // cached static layer
  const key = `${w}x${h}@${dpr}`;
  if (fx.bgKey !== key || !fx.bg) {
    const c = fx.bg ?? document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, w, h);
    drawStatic(g, cam);
    fx.bg = c;
    fx.bgKey = key;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  if (cam.pw < w - 1) {
    ctx.beginPath();
    ctx.rect(cam.ox, 0, cam.pw, h);
    ctx.clip();
  }
  ctx.drawImage(fx.bg, 0, 0, w, h);
  drawScoreboard(ctx, v);
  drawBoard(ctx, v);
  drawBracket(ctx, v);

  // gather balls
  const items: { d: BallDraw; front: boolean }[] = [];
  for (const f of game.balls) {
    const front = f.z < game.hoop.z - RIM_R * 0.9 || f.y > game.hoop.y + 0.8;
    const fade = f.resolved ? Math.max(0, Math.min(1, (LINGER_SECS - f.deadT) / FADE_SECS)) : 1;
    items.push({ d: { b: f, rot: f.rot, alpha: fade, scale: 1, resting: false }, front });
  }
  if (game.ready) {
    const pop = Math.min(1, game.readyAge / 0.2);
    const e = 1 - Math.pow(1 - pop, 3);
    items.push({ d: { b: game.ready, rot: READY_ROT, alpha: e, scale: 0.55 + 0.45 * e + Math.sin(pop * Math.PI) * 0.08, resting: true }, front: true });
  }
  // soft floor shadows first, then each ball layered against the rim on its own
  for (const it of items) drawShadow(ctx, cam, it.d);
  const farFirst = (a: { d: BallDraw }, c: { d: BallDraw }) => c.d.b.z - a.d.b.z;
  drawRimHalf(ctx, v, true);
  for (const it of items.filter((i) => !i.front).sort(farFirst)) drawBall(ctx, v, it.d);
  drawNet(ctx, v);
  drawRimHalf(ctx, v, false);
  for (const it of items.filter((i) => i.front).sort(farFirst)) drawBall(ctx, v, it.d);

  if (v.hint && game.ready && !game.started) drawHint(ctx, v);
  if (game.phase === 'timeup' || game.phase === 'done') drawTimeCard(ctx, v);
  ctx.restore();

  if (cam.pw < w - 1) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.strokeRect(cam.ox, -2, cam.pw, h + 4);
  }
}
