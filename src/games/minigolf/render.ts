import { roundRect, theme } from '../../core/theme';
import { holeBounds, type Hole } from './holes';
import type { Cam } from './camera';
import { BALL_R, CUP_R, STICK_R, SLIDE_R, type World } from './physics';

const C = theme.color;

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  rot: number;
  vr: number;
}

export interface Aim {
  angle: number;
  power: number;
}

export interface Fx {
  time: number;
  /** Per-gear pulse 0..1. */
  gearPop: number[];
  /** Extra spin angle (rad) and angular velocity (rad/s) added when a gear is hit. */
  gearSpin: number[];
  gearSpinV: number[];
  /** Per-bumper squash animation 0..1 (indexed like hole.bumpers). */
  pop: number[];
  /** 0..1 progress of the ball dropping into the cup, or null. */
  sink: number | null;
  particles: Particle[];
  aim: Aim | null;
  /** Unit vectors of the ball's surface markings (z toward viewer); rotated as the ball rolls. */
  ballDots: [number, number, number][];
}

/** Six markings at the octahedron vertices, tilted so a couple are visible at rest. */
export function initBallDots(): [number, number, number][] {
  const base: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  return base.map((p) => rotateDot(rotateDot(p, [1, 0, 0], 0.6), [0, 1, 0], 0.5));
}
/** Rodrigues rotation of p about unit axis u by angle a. */
export function rotateDot(p: [number, number, number], u: [number, number, number], a: number): [number, number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const d = u[0] * p[0] + u[1] * p[1] + u[2] * p[2];
  const cx = u[1] * p[2] - u[2] * p[1];
  const cy = u[2] * p[0] - u[0] * p[2];
  const cz = u[0] * p[1] - u[1] * p[0];
  return [p[0] * c + cx * s + u[0] * d * (1 - c), p[1] * c + cy * s + u[1] * d * (1 - c), p[2] * c + cz * s + u[2] * d * (1 - c)];
}
/** Roll the markings for a displacement (dx, dy) in world px: the top of the ball moves with the motion. */
export function rollBall(dots: [number, number, number][], dx: number, dy: number, r: number) {
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const u: [number, number, number] = [-dy / dist, dx / dist, 0];
  const a = dist / r;
  for (let i = 0; i < dots.length; i++) dots[i] = rotateDot(dots[i], u, a);
}

function hex(c: string): [number, number, number] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
function mix(a: string, b: string, t: number): string {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}
/** Power colour ramp: green -> sun -> coral. */
export function powerColor(p: number): string {
  return p < 0.5 ? mix(C.grass, C.sun, p / 0.5) : mix(C.sun, C.coral, (p - 0.5) / 0.5);
}

/** Soft desaturated tint behind the course. */
export const BG = '#D9E3E6';
const BORDER = '#FFFFFF';
const BORDER_EDGE = '#B9C7CC';

export function drawBackground(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = BG;
  g.fillRect(0, 0, W, H);
}

function polyPath(g: CanvasRenderingContext2D, pts: { x: number; y: number }[], dy = 0) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y + dy) : g.moveTo(p.x, p.y + dy)));
  g.closePath();
}

function chevrons(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number; ax: number; ay: number; kind: 'boost' | 'slow' }, t: number) {
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  // boost pads read as a lighter green, slow pads as a darker green
  g.fillStyle = r.kind === 'boost' ? 'rgba(235,255,220,0.34)' : 'rgba(10,70,35,0.38)';
  g.fillRect(r.x, r.y, r.w, r.h);
  g.translate(r.x + r.w / 2, r.y + r.h / 2);
  g.rotate(Math.atan2(r.ay, r.ax));
  const diag = Math.hypot(r.w, r.h);
  const gap = 30;
  const off = (t * 22) % gap;
  g.strokeStyle = 'rgba(255,255,255,0.4)';
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let x = -diag - gap + off; x < diag; x += gap) {
    for (let y = -diag; y < diag; y += 28) {
      const xo = (Math.round(y / 28) % 2) * (gap / 2);
      g.beginPath();
      g.moveTo(x + xo - 4, y - 6);
      g.lineTo(x + xo + 3, y);
      g.lineTo(x + xo - 4, y + 6);
      g.stroke();
    }
  }
  g.restore();
}

function drawBall(g: CanvasRenderingContext2D, x: number, y: number, s = 1, dots: [number, number, number][] = []) {
  const r = BALL_R * s;
  g.fillStyle = 'rgba(31,37,68,0.28)';
  g.beginPath();
  g.ellipse(x, y + 3 * s, r * 0.95, r * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  // rolling markings: dots on the sphere, foreshortened toward the rim
  g.save();
  g.beginPath();
  g.arc(x, y, r - 0.5, 0, Math.PI * 2);
  g.clip();
  for (const [px, py, pz] of dots) {
    if (pz <= 0.05) continue;
    const ang = Math.atan2(py, px);
    const dr = r * 0.26;
    g.beginPath();
    g.ellipse(x + px * r * 0.92, y + py * r * 0.92, dr * pz + 0.4, dr, ang, 0, Math.PI * 2);
    g.fillStyle = `rgba(232,72,85,${0.35 + 0.6 * pz})`;
    g.fill();
  }
  // fixed specular gloss (lighting doesn't roll)
  g.beginPath();
  g.arc(x - r * 0.32, y - r * 0.34, r * 0.24, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.lineWidth = 2;
  g.strokeStyle = C.ink;
  g.stroke();
}

function fillSolid(g: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
  polyPath(g, pts, 4);
  g.fillStyle = 'rgba(31,37,68,0.22)';
  g.fill();
  polyPath(g, pts);
  g.fillStyle = BORDER;
  g.fill();
  g.lineJoin = 'round';
  g.lineWidth = 2;
  g.strokeStyle = BORDER_EDGE;
  g.stroke();
}

function drawGear(g: CanvasRenderingContext2D, x0: number, y0: number, r0: number, angle: number, pop: number) {
  const x = x0;
  const y = y0;
  const r = r0 * (1 + pop * 0.14);
  g.fillStyle = 'rgba(31,37,68,0.25)';
  g.beginPath();
  g.arc(x, y + 5, r, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = C.sun;
  g.fill();
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.clip();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = '#E39A12';
  const n = 8;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, r * 1.1, (i * 2 * Math.PI) / n, ((i * 2 + 1) * Math.PI) / n);
    g.closePath();
    g.fill();
  }
  // spokes and rim ring make the rotation easy to read
  g.strokeStyle = 'rgba(31,37,68,0.55)';
  g.lineWidth = Math.max(2, r * 0.07);
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos((i * 2 * Math.PI) / n) * r, Math.sin((i * 2 * Math.PI) / n) * r);
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  g.stroke();
  // teeth around the rim (static bouncer: it never rotates)
  g.fillStyle = C.ink;
  const teeth = 12;
  for (let i = 0; i < teeth; i++) {
    g.save();
    g.rotate((i * 2 * Math.PI) / teeth);
    g.fillRect(r * 0.84, -r * 0.07, r * 0.2, r * 0.14);
    g.restore();
  }
  g.restore();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.strokeStyle = C.ink;
  g.stroke();
  g.beginPath();
  g.arc(x, y, Math.max(5, r * 0.22), 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2;
  g.stroke();
}

/** Draw one hole (and its ball, aim guide, particles) through camera `cam`. */
export function drawHole(g: CanvasRenderingContext2D, w: World, cam: Cam, W: number, H: number, fx: Fx) {
  const h: Hole = w.hole;
  const bb = holeBounds(h);
  g.save();
  g.translate(W / 2, H / 2);
  g.scale(cam.s, cam.s);
  g.translate(-cam.cx, -cam.cy);
  g.lineJoin = 'round';

  // drop shadow, straight down
  g.save();
  g.translate(0, 8);
  polyPath(g, h.boundary);
  g.fillStyle = 'rgba(31,37,68,0.2)';
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = 'rgba(31,37,68,0.2)';
  g.stroke();
  g.restore();

  // light border (outer half of a thick stroke; the grass covers the inner half)
  polyPath(g, h.boundary);
  g.lineWidth = 19;
  g.strokeStyle = BORDER_EDGE;
  g.stroke();
  g.lineWidth = 16;
  g.strokeStyle = BORDER;
  g.stroke();

  // grass
  polyPath(g, h.boundary);
  g.fillStyle = C.grass;
  g.fill();
  g.save();
  polyPath(g, h.boundary);
  g.clip();
  g.fillStyle = 'rgba(62,158,80,0.3)';
  for (let y = Math.floor(bb.minY / 45) * 45, i = 0; y < bb.maxY; y += 45, i++) if (i % 2) g.fillRect(bb.minX - 20, y, bb.maxX - bb.minX + 40, 45);
  for (const s of h.sand) {
    g.fillStyle = C.sand;
    g.fillRect(s.x, s.y, s.w, s.h);
    g.fillStyle = 'rgba(201,139,85,0.45)';
    for (let yy = s.y + 6, row = 0; yy < s.y + s.h; yy += 12, row++)
      for (let xx = s.x + 6 + (row % 2) * 7; xx < s.x + s.w; xx += 14) {
        g.beginPath();
        g.arc(xx, yy, 1.4, 0, Math.PI * 2);
        g.fill();
      }
  }
  for (const s of h.slopes) chevrons(g, s, fx.time);
  g.restore();

  // tee marker: a faint ring (not a pill, so it can't be mistaken for a wall)
  g.beginPath();
  g.arc(h.tee.x, h.tee.y, 11, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 2.5;
  g.setLineDash([4, 4]);
  g.stroke();
  g.setLineDash([]);

  // cup
  g.beginPath();
  g.arc(h.cup.x, h.cup.y, CUP_R + 2, 0, Math.PI * 2);
  g.fillStyle = C.grassDark;
  g.fill();
  g.beginPath();
  g.arc(h.cup.x, h.cup.y, CUP_R, 0, Math.PI * 2);
  g.fillStyle = C.ink;
  g.fill();
  g.beginPath();
  g.arc(h.cup.x, h.cup.y + 1.5, CUP_R * 0.7, 0, Math.PI * 2);
  g.fillStyle = '#0f1330';
  g.fill();

  // solids: blocks, squares, triangles (border colour)
  for (const b of h.blocks)
    fillSolid(g, [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
      { x: b.x, y: b.y + b.h },
    ]);
  for (const p of h.solids) fillSolid(g, p);

  // sticks
  g.lineCap = 'round';
  for (const wl of h.walls) {
    g.beginPath();
    g.moveTo(wl.x1, wl.y1 + 4);
    g.lineTo(wl.x2, wl.y2 + 4);
    g.strokeStyle = 'rgba(31,37,68,0.22)';
    g.lineWidth = STICK_R * 2;
    g.stroke();
    g.beginPath();
    g.moveTo(wl.x1, wl.y1);
    g.lineTo(wl.x2, wl.y2);
    g.strokeStyle = BORDER_EDGE;
    g.lineWidth = STICK_R * 2 + 2;
    g.stroke();
    g.strokeStyle = BORDER;
    g.lineWidth = STICK_R * 2;
    g.stroke();
  }

  // bumpers
  h.bumpers.forEach((bm, i) => {
    const pop = fx.pop[i] ?? 0;
    const s = 1 + pop * 0.18;
    g.beginPath();
    g.arc(bm.x, bm.y, bm.r * s, 0, Math.PI * 2);
    g.fillStyle = pop > 0.1 ? C.sun : C.coral;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = C.ink;
    g.stroke();
  });

  // slider
  if (h.mover && w.mover) {
    const m = h.mover;
    const x = w.mover.cx - m.w / 2;
    const y = w.mover.cy - m.h / 2;
    g.fillStyle = 'rgba(31,37,68,0.22)';
    roundRect(g, x - SLIDE_R, y - SLIDE_R + 5, m.w + SLIDE_R * 2, m.h + SLIDE_R * 2, 4);
    g.fill();
    roundRect(g, x - SLIDE_R - 1, y - SLIDE_R - 1, m.w + SLIDE_R * 2 + 2, m.h + SLIDE_R * 2 + 2, 5);
    g.fillStyle = C.teal;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = C.ink;
    g.stroke();
  }

  // gears
  h.gears.forEach((gr, i) => drawGear(g, gr.x, gr.y, gr.r, gr.phase, fx.gearPop[i] ?? 0));

  // flag
  const wave = Math.sin(fx.time * 5) * 2;
  const fx0 = h.cup.x;
  const fy0 = h.cup.y;
  g.strokeStyle = C.ink;
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(fx0, fy0);
  g.lineTo(fx0, fy0 - 38);
  g.stroke();
  g.beginPath();
  g.moveTo(fx0, fy0 - 38);
  g.quadraticCurveTo(fx0 + 10, fy0 - 38 + wave, fx0 + 20, fy0 - 31 + wave);
  g.lineTo(fx0, fy0 - 24);
  g.closePath();
  g.fillStyle = C.coral;
  g.fill();
  g.lineWidth = 2;
  g.stroke();

  // aim guide
  if (fx.aim && !w.moving && !w.sunk) {
    const { angle, power } = fx.aim;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const col = powerColor(power);
    const len = 26 + power * 150;
    for (let d = 16; d < len; d += 13) {
      g.beginPath();
      g.arc(w.x + dx * d, w.y + dy * d, 2.8, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = C.ink;
      g.stroke();
    }
    g.save();
    g.translate(w.x + dx * (len + 4), w.y + dy * (len + 4));
    g.rotate(angle);
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-4, -7);
    g.lineTo(-4, 7);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = C.ink;
    g.stroke();
    g.restore();
    g.beginPath();
    g.arc(w.x, w.y, 15, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(31,37,68,0.18)';
    g.lineWidth = 4;
    g.stroke();
    g.beginPath();
    g.arc(w.x, w.y, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * power);
    g.strokeStyle = col;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.stroke();
  }

  // ball
  if (fx.sink !== null) {
    const t = Math.min(1, fx.sink);
    const e = t * t;
    if (t < 1) drawBall(g, w.x + (h.cup.x - w.x) * e, w.y + (h.cup.y - w.y) * e, 1 - 0.65 * e, fx.ballDots);
  } else {
    drawBall(g, w.x, w.y, 1, fx.ballDots);
  }

  for (const p of fx.particles) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.4)));
    g.fillStyle = p.color;
    g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    g.restore();
  }
  g.restore();
}

/** Screen-space celebration banner. t = seconds since shown. */
export function drawBanner(g: CanvasRenderingContext2D, W: number, H: number, text: string, sub: string, t: number, tone: 'good' | 'bad') {
  const pop = t < 0.35 ? 1 + Math.sin((t / 0.35) * Math.PI) * 0.25 * (1 - t / 0.35) + (t / 0.35 - 1) * 0.0 : 1;
  const scale = Math.min(1, t / 0.12) * pop;
  const size = Math.max(28, Math.min(58, W * 0.13));
  g.save();
  g.translate(W / 2, H * 0.4);
  g.scale(scale, scale);
  g.font = `700 ${size}px ${theme.font.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const tw = g.measureText(text).width;
  const bw = tw + 44;
  const bh = size + 52;
  g.fillStyle = C.ink;
  roundRect(g, -bw / 2, -bh / 2 + 6, bw, bh, 22);
  g.fill();
  g.fillStyle = tone === 'good' ? C.sun : C.coral;
  roundRect(g, -bw / 2, -bh / 2, bw, bh, 22);
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = C.ink;
  g.stroke();
  g.fillStyle = C.ink;
  g.fillText(text, 0, -9);
  g.font = `700 ${Math.round(size * 0.36)}px ${theme.font.body}`;
  g.fillStyle = 'rgba(31,37,68,0.75)';
  g.fillText(sub, 0, size * 0.52);
  g.restore();
}

/** Screen-space power meter along the bottom while dragging. */
export function drawPowerBar(g: CanvasRenderingContext2D, W: number, H: number, power: number) {
  const bw = Math.min(W * 0.6, 260);
  const bh = 14;
  const x = (W - bw) / 2;
  const y = H - 30;
  g.fillStyle = C.ink;
  roundRect(g, x - 3, y - 3 + 3, bw + 6, bh + 6, 10);
  g.fill();
  g.fillStyle = '#fff';
  roundRect(g, x, y, bw, bh, 8);
  g.fill();
  if (power > 0.01) {
    g.save();
    roundRect(g, x, y, bw, bh, 8);
    g.clip();
    const grad = g.createLinearGradient(x, 0, x + bw, 0);
    grad.addColorStop(0, C.grass);
    grad.addColorStop(0.5, C.sun);
    grad.addColorStop(1, C.coral);
    g.fillStyle = grad;
    g.fillRect(x, y, bw * power, bh);
    g.restore();
  }
}

export function drawHint(g: CanvasRenderingContext2D, W: number, H: number, text: string, alpha: number) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = alpha;
  g.font = `700 ${Math.max(13, Math.min(17, W * 0.04))}px ${theme.font.body}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = C.inkSoft;
  g.fillText(text, W / 2, H - 16);
  g.restore();
}

/** Map / zoom-out button, top-right. Touch target is 48px. */
export const MAP_BTN = 48;
export function mapButtonRect(W: number) {
  return { x: W - MAP_BTN - 12, y: 12, s: MAP_BTN };
}
export function drawMapButton(g: CanvasRenderingContext2D, W: number, active: boolean, pressed: boolean) {
  const { x, y, s } = mapButtonRect(W);
  const dy = pressed ? 3 : 0;
  g.fillStyle = C.ink;
  roundRect(g, x, y + 4, s, s, 14);
  g.fill();
  roundRect(g, x, y + dy, s, s, 14);
  g.fillStyle = active ? C.sun : '#fff';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = C.ink;
  g.stroke();
  // magnifier: lens + handle, with a minus (zoom out) or plus (back in)
  const cx = x + s * 0.44;
  const cy = y + dy + s * 0.44;
  const lr = s * 0.2;
  g.lineCap = 'round';
  g.strokeStyle = C.ink;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy, lr, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(cx + lr * 0.72, cy + lr * 0.72);
  g.lineTo(x + s * 0.8, y + dy + s * 0.8);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - lr * 0.5, cy);
  g.lineTo(cx + lr * 0.5, cy);
  if (active) {
    g.moveTo(cx, cy - lr * 0.5);
    g.lineTo(cx, cy + lr * 0.5);
  }
  g.stroke();
}
