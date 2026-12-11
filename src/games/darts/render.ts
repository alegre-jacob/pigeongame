/** Canvas drawing for Darts. Pure view code: everything it needs arrives in a View. */
import { roundRect, theme } from '../../core/theme';
import { BOARD_R, BULL_R, DOUBLE_IN, DOUBLE_OUT, OUTER_BULL_R, SEGMENTS, TREBLE_IN, TREBLE_OUT } from './sim';
import type { Vec } from './sim';

const C = theme.color;
const FONT = theme.font.display;
const TAU = Math.PI * 2;

export type Phase = 'banner' | 'ready' | 'aiming' | 'flying' | 'landed' | 'clearing' | 'end';
export const BANNER_SECS = 1.25;
export const THROW_SECS = 0.4;
export const LANDED_SECS = 0.55;
export const CLEAR_SECS = 0.45;
export const END_SECS = 2.6;

export interface Layout {
  w: number;
  h: number;
  /** Portrait play area (centred on wide screens). */
  pw: number;
  x0: number;
  cx: number;
  cy: number;
  /** Radius of the full board (BOARD_R mm) in px. */
  Rb: number;
  /** px per board mm. */
  s: number;
  /** Dart length in hand (px). */
  dl: number;
  /** Resting dart tip position. */
  rest: Vec;
  /** Presses above this y are ignored. */
  pressMinY: number;
}

export function layout(w: number, h: number): Layout {
  const pw = Math.min(w, h * 0.6);
  const x0 = (w - pw) / 2;
  const Rb = Math.min(pw * 0.47, h * 0.31);
  const cx = w / 2;
  const cy = Rb + 48;
  const dl = Math.min(Rb * 0.62, h * 0.14);
  return { w, h, pw, x0, cx, cy, Rb, s: Rb / BOARD_R, dl, rest: { x: cx, y: h - dl - 74 }, pressMinY: cy + Rb * 0.75 };
}

export function toScreen(L: Layout, p: Vec): Vec {
  return { x: L.cx + p.x * L.s, y: L.cy - p.y * L.s };
}
/** Hand dart tip for a finger position: held above the finger so the thumb never hides it. */
export function handTip(L: Layout, finger: Vec): Vec {
  return { x: finger.x, y: finger.y - L.dl * 1.12 - 8 };
}

export interface StuckDart {
  /** Board mm. */
  p: Vec;
  tilt: number;
  color: string;
  age: number;
}
export interface Pop {
  text: string;
  color: string;
  p: Vec; // screen
  age: number;
  big: boolean;
}
export interface EndInfo {
  total: number;
  best: string;
  trebles: number;
}
export interface View {
  L: Layout;
  t: number;
  phase: Phase;
  phaseT: number;
  round: number;
  dartInRound: number;
  total: number;
  stuck: StuckDart[];
  stuckAlpha: number;
  shake: number;
  /** In-hand dart tip (screen) when aiming/ready; null while flying. */
  hand: Vec | null;
  handColor: string;
  /** Reticle on the board (mm), when aiming. */
  reticle: Vec | null;
  held: number;
  flying: { p: number; from: Vec; to: Vec; color: string } | null;
  pops: Pop[];
  drift: Vec;
  end: EndInfo | null;
  hint: boolean;
}

export const DART_COLORS = [C.coral, C.teal, C.grape];

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string, stroke = C.ink, lw = 0) {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}

function wedge(ctx: CanvasRenderingContext2D, r0: number, r1: number, a0: number, a1: number) {
  ctx.beginPath();
  if (r0 <= 0) ctx.moveTo(0, 0);
  else ctx.arc(0, 0, r0, a1, a0, true);
  ctx.arc(0, 0, r1, a0, a1);
  ctx.closePath();
}

const SURROUND = '#2B3263';
const WIRE = '#6C7396';

function drawBoard(ctx: CanvasRenderingContext2D, L: Layout) {
  const s = L.s;
  // sticker shadow + surround
  ctx.fillStyle = 'rgba(31,37,68,0.18)';
  ctx.beginPath();
  ctx.arc(0, theme.shadowY + 2, BOARD_R * s, 0, TAU);
  ctx.fill();
  ctx.fillStyle = SURROUND;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = theme.outline;
  ctx.beginPath();
  ctx.arc(0, 0, BOARD_R * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const w = TAU / 20;
  for (let i = 0; i < 20; i++) {
    const a0 = -Math.PI / 2 + (i - 0.5) * w;
    const a1 = a0 + w;
    const dark = i % 2 === 0;
    const base = dark ? C.ink : C.bg;
    const ring = dark ? C.coral : C.teal;
    const rings: [number, number, string][] = [
      [OUTER_BULL_R, TREBLE_IN, base],
      [TREBLE_IN, TREBLE_OUT, ring],
      [TREBLE_OUT, DOUBLE_IN, base],
      [DOUBLE_IN, DOUBLE_OUT, ring],
    ];
    for (const [r0, r1, col] of rings) {
      wedge(ctx, r0 * s, r1 * s, a0, a1);
      ctx.fillStyle = col;
      ctx.fill();
    }
  }
  // wires
  ctx.strokeStyle = WIRE;
  ctx.lineWidth = Math.max(1, s * 1.1);
  for (const r of [OUTER_BULL_R, TREBLE_IN, TREBLE_OUT, DOUBLE_IN, DOUBLE_OUT]) {
    ctx.beginPath();
    ctx.arc(0, 0, r * s, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + (i - 0.5) * w;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * OUTER_BULL_R * s, Math.sin(a) * OUTER_BULL_R * s);
    ctx.lineTo(Math.cos(a) * DOUBLE_OUT * s, Math.sin(a) * DOUBLE_OUT * s);
    ctx.stroke();
  }
  // bulls
  ctx.fillStyle = C.teal;
  ctx.beginPath();
  ctx.arc(0, 0, OUTER_BULL_R * s, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.coral;
  ctx.beginPath();
  ctx.arc(0, 0, BULL_R * s, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // outline
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = theme.outline;
  ctx.beginPath();
  ctx.arc(0, 0, DOUBLE_OUT * s, 0, TAU);
  ctx.stroke();
  // numbers
  const size = Math.max(11, 13 * s * 1.15);
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * w;
    const r = 185 * s;
    text(ctx, String(SEGMENTS[i]), Math.cos(a) * r, Math.sin(a) * r, size, C.bg);
  }
}

/** A dart drawn with its tip at the origin and its tail along local +y. */
function drawDartLocal(ctx: CanvasRenderingContext2D, len: number, color: string) {
  const lw = Math.max(1.5, Math.min(3, len * 0.03));
  ctx.lineWidth = lw;
  ctx.strokeStyle = C.ink;
  ctx.lineJoin = 'round';
  // flights (behind)
  const fy0 = len * 0.66;
  ctx.fillStyle = C.sun;
  ctx.beginPath();
  ctx.moveTo(0, fy0);
  ctx.lineTo(-len * 0.17, len * 0.98);
  ctx.lineTo(-len * 0.06, len);
  ctx.lineTo(0, len * 0.9);
  ctx.lineTo(len * 0.06, len);
  ctx.lineTo(len * 0.17, len * 0.98);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // shaft
  ctx.fillStyle = C.ink;
  ctx.fillRect(-len * 0.018, len * 0.4, len * 0.036, len * 0.3);
  // barrel
  ctx.fillStyle = color;
  roundRect(ctx, -len * 0.055, len * 0.14, len * 0.11, len * 0.3, len * 0.04);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(31,37,68,0.55)';
  ctx.lineWidth = Math.max(1, lw * 0.5);
  for (let k = 0; k < 3; k++) {
    const y = len * (0.2 + k * 0.08);
    ctx.beginPath();
    ctx.moveTo(-len * 0.055, y);
    ctx.lineTo(len * 0.055, y);
    ctx.stroke();
  }
  // tip
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = lw;
  ctx.fillStyle = '#E8ECF8';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-len * 0.025, len * 0.15);
  ctx.lineTo(len * 0.025, len * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** `tail` = angle (rad) of the tail from straight down; positive swings it to the left. */
function drawDart(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, tail: number, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(tail);
  drawDartLocal(ctx, len, color);
  ctx.restore();
}

function drawReticle(ctx: CanvasRenderingContext2D, L: Layout, p: Vec, held: number, t: number) {
  const q = toScreen(L, p);
  const r = L.Rb * 0.075;
  const tired = held > 6;
  const col = tired ? C.danger : C.sun;
  const pulse = tired ? 0.65 + 0.35 * Math.sin(t * 14) : 1;
  ctx.save();
  ctx.globalAlpha = 0.8 * pulse;
  ctx.lineCap = 'round';
  for (const [w, c] of [[4, C.ink], [2, col]] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(q.x - r * 1.5, q.y);
    ctx.lineTo(q.x - r * 0.45, q.y);
    ctx.moveTo(q.x + r * 0.45, q.y);
    ctx.lineTo(q.x + r * 1.5, q.y);
    ctx.moveTo(q.x, q.y - r * 1.5);
    ctx.lineTo(q.x, q.y - r * 0.45);
    ctx.moveTo(q.x, q.y + r * 0.45);
    ctx.lineTo(q.x, q.y + r * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDraft(ctx: CanvasRenderingContext2D, L: Layout, d: Vec) {
  const mag = Math.hypot(d.x, d.y);
  const x = L.x0 + 16;
  const y = 22;
  const bw = 86;
  ctx.save();
  ctx.fillStyle = C.surface;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y - 15, bw, 30, 15);
  ctx.fill();
  ctx.stroke();
  // arrow pointing where the draft pushes the dart
  const ang = Math.atan2(-d.y, d.x);
  const ax = x + 17;
  ctx.translate(ax, y);
  ctx.rotate(ang);
  const len = 6 + Math.min(1, mag / 7) * 5;
  ctx.strokeStyle = C.ink;
  ctx.fillStyle = mag > 5 ? C.coral : C.sky;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-len, -3);
  ctx.lineTo(len - 5, -3);
  ctx.lineTo(len - 5, -7);
  ctx.lineTo(len + 3, 0);
  ctx.lineTo(len - 5, 7);
  ctx.lineTo(len - 5, 3);
  ctx.lineTo(-len, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, 'Draft', x + 55, y + 1, 14, C.ink);
}

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

export function render(ctx: CanvasRenderingContext2D, v: View) {
  const { L } = v;
  const { w, h } = L;
  ctx.clearRect(0, 0, w, h);
  // wall
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, C.bg);
  g.addColorStop(1, C.sand);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // floor strip with toe line
  const fy = L.rest.y + L.dl * 0.35;
  ctx.fillStyle = 'rgba(201,139,85,0.35)';
  ctx.fillRect(0, fy, w, h - fy);
  ctx.strokeStyle = C.wood;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(L.x0 + 10, fy);
  ctx.lineTo(L.x0 + L.pw - 10, fy);
  ctx.stroke();
  ctx.setLineDash([]);

  // board + stuck darts (shake together)
  ctx.save();
  const shk = v.shake;
  ctx.translate(L.cx + shk * 0.6, L.cy + shk);
  drawBoard(ctx, L);
  ctx.restore();
  ctx.save();
  ctx.translate(shk * 0.6, shk);
  const sl = L.dl * 0.36;
  for (const d of v.stuck) {
    const q = toScreen(L, d.p);
    const wob = 0.16 * Math.exp(-d.age * 7) * Math.sin(d.age * 42);
    drawDart(ctx, q.x, q.y, sl, d.tilt + wob, d.color, v.stuckAlpha);
  }
  ctx.restore();

  drawDraft(ctx, L, v.drift);

  // aiming helpers
  if (v.phase === 'aiming' && v.reticle && v.hand) {
    const q = toScreen(L, v.reticle);
    ctx.save();
    ctx.strokeStyle = 'rgba(31,37,68,0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(v.hand.x, v.hand.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.restore();
    drawReticle(ctx, L, v.reticle, v.held, v.t);
  }

  // darts remaining pips
  const pipY = L.h - 26;
  for (let i = 0; i < 3; i++) {
    const spent = i < v.dartInRound || (i === v.dartInRound && v.phase !== 'ready' && v.phase !== 'banner' && v.phase !== 'clearing');
    const x = L.cx + (i - 1) * 46;
    drawDart(ctx, x, pipY - 14, 30, 0, DART_COLORS[i], spent ? 0.22 : 1);
  }

  // dart in hand / resting
  if (v.hand && v.phase !== 'end') {
    const bob = v.phase === 'ready' ? Math.sin(v.t * 3) * 3 : 0;
    const jig = v.phase === 'aiming' ? Math.min(1, v.held / 4) * Math.sin(v.t * 21) * 0.03 : 0;
    drawDart(ctx, v.hand.x, v.hand.y + bob, L.dl, jig, v.handColor);
  }
  if (v.flying) {
    const f = v.flying;
    const p = Math.min(1, f.p);
    const e = easeOut(p) * 0.65 + p * 0.35;
    const x = f.from.x + (f.to.x - f.from.x) * e;
    const y = f.from.y + (f.to.y - f.from.y) * e;
    const len = L.dl + (sl - L.dl) * easeOut(p);
    const dx = f.to.x - f.from.x;
    const dy = f.to.y - f.from.y;
    const tail = Math.atan2(dx, Math.max(40, -dy));
    // soft shadow smear
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.ellipse(x, y + len * 0.9, len * 0.16, len * 0.05, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    drawDart(ctx, x, y, len, tail, f.color);
  }

  // pops
  for (const p of v.pops) {
    const k = Math.min(1, p.age / 0.9);
    const rise = easeOut(Math.min(1, p.age / 0.5)) * L.Rb * 0.22;
    const sc = p.age < 0.12 ? 0.6 + (p.age / 0.12) * 0.55 : p.age < 0.25 ? 1.15 - ((p.age - 0.12) / 0.13) * 0.15 : 1;
    ctx.save();
    ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    const size = (p.big ? 0.19 : 0.15) * L.Rb * sc;
    const y = p.p.y - L.Rb * 0.14 - rise;
    const x = Math.max(L.x0 + 50, Math.min(L.x0 + L.pw - 50, p.p.x));
    text(ctx, p.text, x, y, Math.max(18, size), p.color, C.ink, 6);
    ctx.restore();
  }

  // hint
  if (v.hint && v.phase === 'ready') {
    const a = 0.65 + 0.35 * Math.sin(v.t * 3);
    ctx.save();
    ctx.globalAlpha = a;
    text(ctx, 'Press low, aim, flick up!', L.cx, L.cy + L.Rb + 28, 17, C.ink);
    const yy = L.rest.y + L.dl * 0.5 - ((v.t * 60) % 40);
    ctx.strokeStyle = C.inkSoft;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = a * (1 - ((v.t * 60) % 40) / 40);
    ctx.beginPath();
    ctx.moveTo(L.cx + 70, yy);
    ctx.lineTo(L.cx + 70, yy - 22);
    ctx.moveTo(L.cx + 62, yy - 14);
    ctx.lineTo(L.cx + 70, yy - 24);
    ctx.lineTo(L.cx + 78, yy - 14);
    ctx.stroke();
    ctx.restore();
  }

  // banner
  if (v.phase === 'banner') {
    const p = v.phaseT / BANNER_SECS;
    const a = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1;
    const sc = 0.85 + 0.15 * easeOut(Math.min(1, p / 0.2));
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.translate(L.cx, L.cy + L.Rb * 0.1);
    ctx.scale(sc, sc);
    const bw = Math.min(L.pw * 0.7, 260);
    ctx.fillStyle = C.sun;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4;
    roundRect(ctx, -bw / 2, -34 + 4, bw, 68, 24);
    ctx.fillStyle = 'rgba(31,37,68,0.25)';
    ctx.fill();
    roundRect(ctx, -bw / 2, -34, bw, 68, 24);
    ctx.fillStyle = C.sun;
    ctx.fill();
    ctx.stroke();
    text(ctx, `Round ${v.round + 1}`, 0, 2, 38, C.ink);
    ctx.restore();
  }

  // end card
  if (v.phase === 'end' && v.end) {
    const p = Math.min(1, v.phaseT / 0.35);
    ctx.save();
    ctx.fillStyle = `rgba(31,37,68,${0.35 * p})`;
    ctx.fillRect(0, 0, w, h);
    const cw = Math.min(L.pw * 0.82, 320);
    const ch = 210;
    ctx.translate(L.cx, L.cy + L.Rb * 0.25);
    const sc = 0.8 + 0.2 * easeOut(p);
    ctx.scale(sc, sc);
    ctx.globalAlpha = p;
    ctx.fillStyle = 'rgba(31,37,68,0.25)';
    roundRect(ctx, -cw / 2, -ch / 2 + 5, cw, ch, 26);
    ctx.fill();
    ctx.fillStyle = C.surface;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4;
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 26);
    ctx.fill();
    ctx.stroke();
    text(ctx, 'Game shot!', 0, -ch / 2 + 32, 24, C.inkSoft);
    text(ctx, String(v.end.total), 0, -ch / 2 + 90, 72, C.coral, C.ink, 7);
    text(ctx, 'points', 0, -ch / 2 + 136, 18, C.inkSoft);
    text(ctx, `Best ${v.end.best}  ·  Trebles ${v.end.trebles}`, 0, -ch / 2 + 174, 18, C.ink);
    ctx.restore();
  }
}
