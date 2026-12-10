import { roundRect, theme } from '../../core/theme';
import { LOGICAL_H, LOGICAL_W, type Hole } from './holes';
import { BALL_R, CUP_R, WALL_R, type World } from './physics';

const C = theme.color;

export interface View {
  scale: number;
  ox: number;
  oy: number;
}

export function computeView(W: number, H: number): View {
  const pad = 6;
  const scale = Math.min((W - pad * 2) / LOGICAL_W, (H - pad * 2) / LOGICAL_H);
  return { scale, ox: (W - LOGICAL_W * scale) / 2, oy: (H - LOGICAL_H * scale) / 2 };
}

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
  /** Per-bumper squash animation 0..1 (indexed like hole.bumpers). */
  pop: number[];
  /** 0..1 progress of the ball dropping into the cup, or null. */
  sink: number | null;
  particles: Particle[];
  aim: Aim | null;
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

export function drawBackground(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  // faint dotted paper texture
  g.fillStyle = 'rgba(31,37,68,0.05)';
  for (let y = 12; y < H; y += 28) for (let x = ((y / 28) % 2) * 14 + 8; x < W; x += 28) g.fillRect(x, y, 2, 2);
}

function polyPath(g: CanvasRenderingContext2D, pts: { x: number; y: number }[], dy = 0) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y + dy) : g.moveTo(p.x, p.y + dy)));
  g.closePath();
}

function capsule(g: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, rad: number, color: string) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.strokeStyle = C.ink;
  g.lineWidth = rad * 2;
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = rad * 2 - 4;
  g.stroke();
}

function chevrons(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number; ax: number; ay: number }, t: number) {
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.07)';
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

function drawBall(g: CanvasRenderingContext2D, x: number, y: number, s = 1) {
  const r = BALL_R * s;
  g.fillStyle = 'rgba(31,37,68,0.28)';
  g.beginPath();
  g.ellipse(x, y + 3 * s, r * 0.95, r * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = C.ink;
  g.stroke();
  g.beginPath();
  g.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, Math.PI * 2);
  g.fillStyle = 'rgba(90,169,255,0.55)';
  g.fill();
}

/** Draw one hole (and its ball, aim guide, particles) in logical space. */
export function drawHole(g: CanvasRenderingContext2D, w: World, view: View, offsetX: number, fx: Fx) {
  const h: Hole = w.hole;
  g.save();
  g.translate(view.ox + offsetX, view.oy);
  g.scale(view.scale, view.scale);

  // hard drop shadow, straight down
  polyPath(g, h.boundary, 8);
  g.fillStyle = 'rgba(31,37,68,0.22)';
  g.fill();

  // grass
  polyPath(g, h.boundary);
  g.fillStyle = C.grass;
  g.fill();
  g.save();
  polyPath(g, h.boundary);
  g.clip();
  g.fillStyle = 'rgba(62,158,80,0.35)';
  for (let y = 0, i = 0; y < LOGICAL_H; y += 45, i++) if (i % 2) g.fillRect(0, y, LOGICAL_W, 45);
  // sand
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
    g.strokeStyle = 'rgba(31,37,68,0.35)';
    g.lineWidth = 2;
    g.setLineDash([6, 5]);
    g.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
    g.setLineDash([]);
  }
  for (const s of h.slopes) chevrons(g, s, fx.time);
  g.restore();

  // tee mat
  g.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(g, h.tee.x - 16, h.tee.y - 10, 32, 20, 8);
  g.fill();
  g.strokeStyle = 'rgba(31,37,68,0.35)';
  g.lineWidth = 2;
  g.stroke();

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

  // walls: ink pass then wood pass
  const caps: [number, number, number, number][] = [];
  const b = h.boundary;
  for (let i = 0; i < b.length; i++) caps.push([b[i].x, b[i].y, b[(i + 1) % b.length].x, b[(i + 1) % b.length].y]);
  for (const wl of h.walls) caps.push([wl.x1, wl.y1, wl.x2, wl.y2]);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = C.ink;
  g.lineWidth = WALL_R * 2;
  for (const c of caps) {
    g.beginPath();
    g.moveTo(c[0], c[1]);
    g.lineTo(c[2], c[3]);
    g.stroke();
  }
  for (const bl of h.blocks) {
    roundRect(g, bl.x - WALL_R, bl.y - WALL_R, bl.w + WALL_R * 2, bl.h + WALL_R * 2, WALL_R);
    g.fillStyle = C.ink;
    g.fill();
  }
  g.strokeStyle = C.wood;
  g.lineWidth = WALL_R * 2 - 4;
  for (const c of caps) {
    g.beginPath();
    g.moveTo(c[0], c[1]);
    g.lineTo(c[2], c[3]);
    g.stroke();
  }
  for (const bl of h.blocks) {
    roundRect(g, bl.x - WALL_R + 2, bl.y - WALL_R + 2, bl.w + WALL_R * 2 - 4, bl.h + WALL_R * 2 - 4, WALL_R - 2);
    g.fillStyle = C.wood;
    g.fill();
  }

  // bumpers
  h.bumpers.forEach((bm, i) => {
    const pop = fx.pop[i] ?? 0;
    const s = 1 + pop * 0.18;
    g.fillStyle = 'rgba(31,37,68,0.25)';
    g.beginPath();
    g.ellipse(bm.x, bm.y + 5, bm.r * s, bm.r * 0.8 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(bm.x, bm.y, bm.r * s, 0, Math.PI * 2);
    g.fillStyle = pop > 0.1 ? C.sun : C.coral;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = C.ink;
    g.stroke();
    g.beginPath();
    g.arc(bm.x, bm.y, bm.r * 0.55 * s, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 2;
    g.stroke();
  });

  // moving obstacle
  if (h.mover && w.mover) {
    const m = h.mover;
    const mg = w.mover;
    if (m.kind === 'slide') {
      const x = mg.cx - m.w / 2;
      const y = mg.cy - m.h / 2;
      g.fillStyle = 'rgba(31,37,68,0.2)';
      roundRect(g, x - WALL_R, y - WALL_R + 6, m.w + WALL_R * 2, m.h + WALL_R * 2, WALL_R);
      g.fill();
      roundRect(g, x - WALL_R, y - WALL_R, m.w + WALL_R * 2, m.h + WALL_R * 2, WALL_R);
      g.fillStyle = C.ink;
      g.fill();
      roundRect(g, x - WALL_R + 2, y - WALL_R + 2, m.w + WALL_R * 2 - 4, m.h + WALL_R * 2 - 4, WALL_R - 2);
      g.fillStyle = C.sun;
      g.fill();
    } else {
      const hx = (Math.cos(mg.angle) * m.len) / 2;
      const hy = (Math.sin(mg.angle) * m.len) / 2;
      const rad = m.thick / 2 + 2;
      g.save();
      g.translate(0, 6);
      g.globalAlpha = 0.2;
      capsule(g, mg.cx - hx, mg.cy - hy, mg.cx + hx, mg.cy + hy, rad, C.ink);
      g.restore();
      capsule(g, mg.cx - hx, mg.cy - hy, mg.cx + hx, mg.cy + hy, rad, C.sun);
      g.beginPath();
      g.arc(m.x, m.y, rad + 3, 0, Math.PI * 2);
      g.fillStyle = C.teal;
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = C.ink;
      g.stroke();
    }
  }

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
  g.lineJoin = 'round';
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
    const tx = w.x + dx * (len + 4);
    const ty = w.y + dy * (len + 4);
    g.save();
    g.translate(tx, ty);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-4, -7);
    g.lineTo(-4, 7);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.strokeStyle = C.ink;
    g.stroke();
    g.restore();
    // power ring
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
    const x = w.x + (h.cup.x - w.x) * e;
    const y = w.y + (h.cup.y - w.y) * e;
    if (t < 1) drawBall(g, x, y, 1 - 0.65 * e);
  } else {
    drawBall(g, w.x, w.y);
  }

  // confetti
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
