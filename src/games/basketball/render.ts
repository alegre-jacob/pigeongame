/** Canvas drawing for Basketball. Pure view code: everything arrives via a View. */
import { roundRect, theme } from '../../core/theme';
import { BALL_R, BALL_Y0, LINGER_SECS, BOARD_BOTTOM, BOARD_TOP, BOARD_W, NET_DEPTH, RIM_R, WALL_Z, boardZ } from './sim';
import type { Ball, Game, Vec3 } from './sim';

const C = theme.color;
const FONT = theme.font.display;
const INK = C.ink;
const TAU = Math.PI * 2;
const ORANGE = '#FF8A3D';
const WALL = '#7FC4F5';
const WALL_DARK = '#63AEE6';
const FLOOR = '#F3D9A4';
const FLOOR_LINE = '#E3C386';

// ---- camera ----
const CAM = { y: 1.9, z: -2.5 };
const F0 = 609; // focal length at the 360x640 design size
const CY0 = 306; // screen y of the camera axis at design size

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
  /** World x the camera is centred on (follows the ball's spawn). */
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

// ---- effects ----
interface Pop {
  text: string;
  x: number;
  y: number;
  age: number;
  color: string;
  size: number;
}
interface Conf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  color: string;
  rot: number;
}
export interface FX {
  pops: Pop[];
  conf: Conf[];
  spin: number;
  seed: number;
}
export const createFX = (): FX => ({ pops: [], conf: [], spin: 0, seed: 1 });
const rnd = (fx: FX) => {
  fx.seed = (Math.imul(fx.seed, 1664525) + 1013904223) >>> 0;
  return fx.seed / 4294967296;
};

export function updateFX(fx: FX, dt: number) {
  for (const p of fx.pops) p.age += dt;
  fx.pops = fx.pops.filter((p) => p.age < 1.1);
  for (const c of fx.conf) {
    c.age += dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 900 * dt;
    c.rot += dt * 9;
  }
  fx.conf = fx.conf.filter((c) => c.age < 1);
}

export function spawnMake(fx: FX, cam: Cam, hoop: Vec3, swish: boolean) {
  const p = project(cam, hoop.x, hoop.y, hoop.z);
  const s = cam.s;
  fx.pops.push({ text: swish ? 'Swish!' : 'Nice!', x: p.x, y: p.y - 56 * s, age: 0, color: swish ? C.sun : C.teal, size: swish ? 34 * s : 28 * s });
  fx.pops.push({ text: '+1', x: p.x + 70 * s, y: p.y - 10 * s, age: 0.05, color: '#fff', size: 22 * s });
  const cols = [C.coral, C.sun, C.teal, C.sky, C.grape];
  const n = swish ? 22 : 12;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (rnd(fx) - 0.5) * 2.4;
    const v = (160 + rnd(fx) * 260) * s;
    fx.conf.push({ x: p.x, y: p.y - 10 * s, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, color: cols[i % cols.length], rot: rnd(fx) * TAU });
  }
}

// ---- view ----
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

/** Hoop pose with a quick vertical rattle after rim contact. */
function shaken(game: Game): Vec3 {
  const a = game.rimShake * 0.035 * Math.sin(game.rimT * 55);
  return { x: game.hoop.x, y: game.hoop.y + a, z: game.hoop.z };
}

function drawBackground(ctx: CanvasRenderingContext2D, v: View) {
  const { cam } = v;
  const { w, h, s } = cam;
  const wallY = project(cam, 0, 0, WALL_Z).y;
  // wall
  ctx.fillStyle = WALL;
  ctx.fillRect(0, 0, w, wallY);
  // wall panels
  ctx.fillStyle = WALL_DARK;
  const pwid = 90 * s;
  for (let x = cam.cx - pwid * 6 - ((cam.camX * 40 * s) % (pwid * 2)); x < w + pwid; x += pwid * 2) ctx.fillRect(x, 0, pwid, wallY);
  // padding band at base of wall
  ctx.fillStyle = C.grape;
  ctx.fillRect(0, wallY - 22 * s, w, 22 * s);
  ctx.fillStyle = INK;
  ctx.fillRect(0, wallY - 22 * s - 2, w, 3);
  // pennants
  const flags = [C.coral, C.sun, C.teal, C.grape, C.coral, C.sun, C.teal];
  const top = Math.max(0, (cam.cy0 - 306 * s) + 6 * s);
  const step = 56 * s;
  const n = Math.ceil(w / step) + 2;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.beginPath();
  ctx.moveTo(0, top + 4 * s);
  ctx.quadraticCurveTo(w / 2, top + 22 * s, w, top + 4 * s);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const x = i * step - step * 0.3;
    const t = x / w;
    const y = top + 4 * s + 18 * s * 2 * t * (1 - t) * 1.0 + 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 30 * s, y + 3 * s);
    ctx.lineTo(x + 14 * s, y + 30 * s);
    ctx.closePath();
    fillStroke(ctx, flags[i % flags.length], 2.5);
  }
  // floor
  ctx.fillStyle = FLOOR;
  ctx.fillRect(0, wallY, w, h - wallY);
  ctx.strokeStyle = FLOOR_LINE;
  ctx.lineWidth = 2;
  for (let x = -10; x <= 10; x++) {
    const a = project(cam, x * 0.9, 0, WALL_Z);
    const b = project(cam, x * 0.9, 0, -2.2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // key (paint)
  const k = [project(cam, -2.1, 0, 1.2), project(cam, 2.1, 0, 1.2), project(cam, 1.5, 0, 9), project(cam, -1.5, 0, 9)];
  quad(ctx, k);
  ctx.fillStyle = 'rgba(255,107,91,0.78)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // free-throw line
  const fl = [project(cam, -2.1, 0, 1.2), project(cam, 2.1, 0, 1.2)];
  ctx.beginPath();
  ctx.moveTo(fl[0].x, fl[0].y);
  ctx.lineTo(fl[1].x, fl[1].y);
  ctx.lineWidth = 5 * s;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  // wall / floor line
  ctx.fillStyle = INK;
  ctx.fillRect(0, wallY - 1, w, 3);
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
  // soft shadow
  ctx.save();
  ctx.translate(0, 6 * s);
  quad(ctx, corners(x0, x1, y0, y1));
  ctx.fillStyle = 'rgba(31,37,68,0.18)';
  ctx.fill();
  ctx.restore();
  const body = corners(x0, x1, y0, y1);
  quad(ctx, body);
  fillStroke(ctx, '#FFFFFF', 4);
  // target square
  const inner = corners(hp.x - 0.33, hp.x + 0.33, hp.y - 0.05, hp.y + 0.55);
  quad(ctx, inner);
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.coral;
  ctx.stroke();
  // top shine
  const sh = corners(x0 + 0.1, x1 - 0.1, y1 - 0.2, y1 - 0.1);
  quad(ctx, sh);
  ctx.fillStyle = 'rgba(90,169,255,0.25)';
  ctx.fill();
}

function ringPts(cam: Cam, hp: Vec3, from: number, to: number, n = 20): P2[] {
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
/** Rim half: far = the side away from the camera (behind the ball), near = in front. */
function drawRimHalf(ctx: CanvasRenderingContext2D, v: View, far: boolean) {
  const { cam, game } = v;
  const pts = far ? ringPts(cam, shaken(game), 0, Math.PI) : ringPts(cam, shaken(game), Math.PI, TAU);
  const w = 7 * cam.s;
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 5;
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
  ctx.lineWidth = 9 * cam.s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = '#B8BED6';
  ctx.lineWidth = 4 * cam.s;
  ctx.stroke();
}

function drawNet(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const hp = shaken(game);
  const SEG = 12;
  const ROWS = 5;
  const sway = game.netSway * Math.sin(game.netT * 16) * Math.exp(-game.netT * 1.2);
  const grid: P2[][] = [];
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS;
    const rad = RIM_R * (1 - 0.38 * t);
    const row: P2[] = [];
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * TAU + 0.26;
      const off = sway * 0.16 * t * t;
      row.push(project(cam, hp.x + Math.cos(a) * rad + off, hp.y - NET_DEPTH * t * (1 - game.netSway * 0.1 * (1 - t)), hp.z + Math.sin(a) * rad));
    }
    grid.push(row);
  }
  ctx.lineCap = 'round';
  const draw = (col: string, lw: number) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    for (let i = 0; i < SEG; i++) {
      // diagonal strings
      ctx.beginPath();
      for (let r = 0; r <= ROWS; r++) {
        const p = grid[r][(i + (r % 2)) % SEG];
        if (r === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (let r = 1; r <= ROWS; r++) {
      ctx.beginPath();
      for (let i = 0; i <= SEG; i++) {
        const p = grid[r][i % SEG];
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  };
  draw(INK, 4 * cam.s);
  draw('#FFFFFF', 2 * cam.s);
}

function seams(ctx: CanvasRenderingContext2D, r: number, spin: number) {
  ctx.save();
  ctx.rotate(spin);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -r);
  ctx.lineTo(0, r);
  ctx.stroke();
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sgn * r * 1.25, 0, r * 0.95, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, v: View, b: Ball, o: { scale?: number; spin?: number; alpha?: number; resting?: boolean } = {}) {
  const { cam } = v;
  const scale = o.scale ?? 1;
  const resting = o.resting ?? false;
  const spin = o.spin ?? 0;
  const p = project(cam, b.x, b.y, b.z);
  let x = p.x;
  let y = p.y;
  if (resting && v.drag.active) {
    x += v.drag.dx;
    y += v.drag.dy;
  }
  const r = BALL_R * p.k * scale;
  if (r < 1) return;
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  // floor shadow
  const sp = project(cam, b.x, 0, b.z);
  const hgt = Math.max(0, b.y - BALL_R);
  const sa = Math.max(0.05, 0.28 - hgt * 0.06);
  ctx.fillStyle = `rgba(31,37,68,${sa})`;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y, BALL_R * sp.k * 1.1, BALL_R * sp.k * 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = ORANGE;
  ctx.fill();
  ctx.save();
  ctx.clip();
  seams(ctx, r, spin);
  // shade
  ctx.fillStyle = 'rgba(229,101,31,0.55)';
  ctx.beginPath();
  ctx.arc(r * 0.35, r * 0.4, r * 1.15, 0, TAU);
  ctx.arc(0, 0, r, 0, TAU, true);
  ctx.fill('evenodd');
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.lineWidth = Math.max(2, 3 * cam.s);
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.2, r * 0.12, -0.7, 0, TAU);
  ctx.fill();
  ctx.restore();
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

function drawHint(ctx: CanvasRenderingContext2D, v: View) {
  const { cam } = v;
  const s = cam.s;
  const b = ballScreen(cam, v.game.startX, BALL_Y0, v.game.startZ);
  const ph = (v.t * 1.3) % 1;
  const len = 120 * s;
  const y0 = b.y - b.r - 14 * s;
  const y = y0 - ph * len;
  const a = Math.sin(ph * Math.PI);
  ctx.save();
  ctx.globalAlpha = a;
  // finger dot
  ctx.beginPath();
  ctx.arc(b.x, y, 15 * s, 0, TAU);
  fillStroke(ctx, '#fff', 3);
  ctx.globalAlpha = a * 0.7;
  ctx.lineWidth = 6 * s;
  ctx.strokeStyle = '#fff';
  ctx.setLineDash([2, 12 * s]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(b.x, y0);
  ctx.lineTo(b.x, y);
  ctx.stroke();
  ctx.restore();
  drawText(ctx, 'Flick up to shoot!', cam.cx, b.y - b.r - 150 * s, 22 * s, '#fff');
}

function drawTimeCard(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game } = v;
  const s = cam.s;
  const t = Math.min(1, game.phaseT / 0.25);
  const pop = 1 - Math.pow(1 - t, 3);
  const cw = 230 * s;
  const ch = 130 * s;
  ctx.save();
  ctx.fillStyle = `rgba(31,37,68,${0.35 * pop})`;
  ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.translate(cam.cx, cam.cy0 + 40 * s);
  ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  ctx.globalAlpha = pop;
  roundRect(ctx, -cw / 2, -ch / 2 + 6 * s, cw, ch, 24 * s);
  ctx.fillStyle = 'rgba(31,37,68,0.3)';
  ctx.fill();
  roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 24 * s);
  fillStroke(ctx, C.sun, 4);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = pop;
  drawText(ctx, 'Time!', cam.cx, cam.cy0 + 18 * s, 54 * s, '#fff', 1, -0.04);
  drawText(ctx, `${game.baskets} basket${game.baskets === 1 ? '' : 's'}`, cam.cx, cam.cy0 + 70 * s, 24 * s, '#fff');
  ctx.restore();
}

export function render(ctx: CanvasRenderingContext2D, v: View) {
  const { cam, game, fx } = v;
  const { w, h } = cam;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  // play area (clipped on wide screens)
  ctx.save();
  if (cam.pw < w - 1) {
    roundRect(ctx, cam.ox, 0, cam.pw, h, 0);
    ctx.clip();
  }
  drawBackground(ctx, v);
  drawBoard(ctx, v);
  drawBracket(ctx, v);

  // every ball is layered on its own: in front of the hoop, or between the rim's far and near halves
  const items: { b: Ball; front: boolean; o: Parameters<typeof drawBall>[3] }[] = [];
  for (const f of game.balls) {
    const front = f.z < game.hoop.z - RIM_R * 0.9 || f.y > game.hoop.y + 0.8;
    const fade = f.resolved ? Math.max(0, Math.min(1, (LINGER_SECS - f.deadT) / 0.25)) : 1;
    items.push({ b: f, front, o: { spin: f.age * 6, alpha: fade } });
  }
  if (game.ready) {
    const pop = Math.min(1, game.readyAge / 0.18);
    const sc = 1 - Math.pow(1 - pop, 3);
    items.push({ b: game.ready, front: true, o: { scale: 0.4 + 0.6 * sc + Math.sin(pop * Math.PI) * 0.1, resting: true } });
  }
  const farFirst = (a: { b: Ball }, c: { b: Ball }) => c.b.z - a.b.z;
  drawRimHalf(ctx, v, true);
  for (const it of items.filter((i) => !i.front).sort(farFirst)) drawBall(ctx, v, it.b, it.o);
  drawNet(ctx, v);
  drawRimHalf(ctx, v, false);
  for (const it of items.filter((i) => i.front).sort(farFirst)) drawBall(ctx, v, it.b, it.o);

  if (v.hint && game.ready && !game.started) drawHint(ctx, v);

  for (const c of fx.conf) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - c.age);
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-4 * cam.s, -2.5 * cam.s, 8 * cam.s, 5 * cam.s);
    ctx.restore();
  }
  for (const p of fx.pops) {
    const t = p.age / 1.1;
    const sc = t < 0.15 ? 0.5 + (t / 0.15) * 0.7 : 1.2 - Math.min(0.2, (t - 0.15) * 0.4);
    drawText(ctx, p.text, p.x, p.y - t * 40 * cam.s, p.size * sc, p.color, Math.min(1, (1 - t) * 2.5), -0.05);
  }

  if (game.phase === 'timeup' || game.phase === 'done') drawTimeCard(ctx, v);
  ctx.restore();

  // outline around the play area on wide screens
  if (cam.pw < w - 1) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.strokeRect(cam.ox, -2, cam.pw, h + 4);
  }
}
