/** Canvas drawing for Archery. Pure view code: everything it needs arrives in a View. */
import { roundRect, theme } from '../../core/theme';
import { mulberry32 } from '../../core/seed';
import type { EndConfig, Vec, Wind } from './sim';
import { AIM_SECS, ARROWS_PER_END, ENDS, reticleSpan, ringRadius, windGlyph } from './sim';

const C = theme.color;
const FONT = theme.font.display;
const TAU = Math.PI * 2;

export type Phase = 'banner' | 'ready' | 'drawing' | 'flying' | 'landed' | 'finished';
export const BANNER_SECS = 1.9;

export interface Layout {
  cx: number;
  cy: number;
  R: number;
  hy: number;
  base: number;
}

/** Perspective-ish placement: farther targets are smaller and sit closer to the horizon. */
export function layout(w: number, h: number, distance: number): Layout {
  const baseR = Math.min(w * 0.32, h * 0.2);
  const R = Math.max(26, baseR * Math.pow(30 / distance, 0.75));
  const hy = h * 0.27;
  const base0 = hy + h * 0.31 * Math.pow(30 / distance, 0.9);
  let cy = base0 - 1.45 * R;
  cy = Math.max(cy, R + 80);
  cy = Math.min(cy, Math.max(R + 80, h * 0.55));
  return { cx: w / 2, cy, R, hy, base: cy + 1.45 * R };
}

export interface StuckArrow {
  x: number;
  y: number;
  ring: number;
  age: number;
}
export interface Particle {
  x: number;
  y: number;
  s: number;
  ph: number;
}
export function makeParticles(seed: number): Particle[] {
  const r = mulberry32((seed ^ 0x5eed) >>> 0);
  return Array.from({ length: 22 }, () => ({ x: r(), y: r(), s: 0.6 + r() * 0.8, ph: r() * TAU }));
}

export interface View {
  w: number;
  h: number;
  t: number;
  particles: Particle[];
  end: EndConfig;
  endIdx: number;
  /** 0-based arrow index in the current end (the one being shot / just shot). */
  arrowIdx: number;
  phase: Phase;
  phaseT: number;
  /** 0..1 auto-draw progress. */
  draw: number;
  /** Red timer ring visible (RING_DELAY after full draw). */
  full: boolean;
  /** 0..1 of the aim timer elapsed. */
  aimElapsed: number;
  /** Wind for the current arrow, previous arrow's wind, and seconds since it changed. */
  wind: Wind;
  prevWind: Wind;
  windT: number;
  /** 0 at rest (no reticle before the press), fades in over ~0.15s when drawing starts. */
  reticleAlpha: number;
  /** Reticle aim point including sway, tu. */
  aim: Vec;
  stuck: StuckArrow[];
  flight: null | { p: number; impact: Vec };
  pop: null | StuckArrow;
  total: number;
  endTotal: number | null;
  hint: boolean;
}

// ---- small helpers -------------------------------------------------------------
type G = CanvasRenderingContext2D;

function ink(g: G, lw: number = theme.outline) {
  g.strokeStyle = C.ink;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.lineCap = 'round';
}
function fillStroke(g: G, fill: string, lw: number = theme.outline) {
  g.fillStyle = fill;
  g.fill();
  ink(g, lw);
  g.stroke();
}
function text(g: G, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', stroke = 0) {
  g.font = `700 ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  if (stroke) {
    ink(g, stroke);
    g.strokeText(s, x, y);
  }
  g.fillStyle = color;
  g.fillText(s, x, y);
}
function panel(g: G, x: number, y: number, w: number, h: number, fill = '#FFFFFF') {
  g.fillStyle = C.ink;
  roundRect(g, x, y + theme.shadowY, w, h, 14);
  g.fill();
  roundRect(g, x, y, w, h, 14);
  fillStroke(g, fill);
}

// ---- scene ---------------------------------------------------------------------
function drawSky(g: G, v: View, L: Layout) {
  const { w, h, t } = v;
  const grad = g.createLinearGradient(0, 0, 0, L.hy + 20);
  grad.addColorStop(0, '#6DB4FF');
  grad.addColorStop(1, '#D8EEFF');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // sun
  g.beginPath();
  g.arc(w * 0.82, L.hy * 0.5 + 18, 20, 0, TAU);
  fillStroke(g, C.sun);

  // clouds drift with the wind
  const wx = v.wind.speed * 2 * Math.cos(v.wind.angle);
  const clouds = [
    [0.15, 0.34, 1],
    [0.55, 0.22, 0.8],
    [0.85, 0.5, 0.65],
  ];
  for (const [fx, fy, s] of clouds) {
    const x = (((fx * w + wx * 5 * t) % (w + 160)) + w + 160) % (w + 160) - 80;
    const y = L.hy * fy + 30;
    g.beginPath();
    g.arc(x, y, 14 * s, 0, TAU);
    g.arc(x + 16 * s, y - 8 * s, 17 * s, 0, TAU);
    g.arc(x + 34 * s, y, 13 * s, 0, TAU);
    g.fillStyle = '#FFFFFF';
    g.fill();
    roundRect(g, x - 14 * s, y - 2 * s, 62 * s, 14 * s, 7 * s);
    g.fill();
  }
}

function drawGround(g: G, v: View, L: Layout) {
  const { w, h } = v;
  // far hills
  g.beginPath();
  g.moveTo(0, L.hy + 6);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, L.hy - 16 - 14 * Math.sin(x * 0.012 + 1) - 8 * Math.sin(x * 0.031));
  g.lineTo(w, L.hy + 6);
  g.closePath();
  g.fillStyle = '#8FD89C';
  g.fill();
  // near hills
  g.beginPath();
  g.moveTo(0, L.hy + 12);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, L.hy - 3 - 7 * Math.sin(x * 0.02 + 3));
  g.lineTo(w, L.hy + 12);
  g.closePath();
  g.fillStyle = C.grass;
  g.fill();
  // field
  g.fillStyle = C.grass;
  g.fillRect(0, L.hy + 4, w, h - L.hy);
  // converging lane stripes
  const vx = w / 2;
  const n = 8;
  for (let i = -n; i < n; i += 2) {
    g.beginPath();
    g.moveTo(vx + i * 6, L.hy + 4);
    g.lineTo(vx + (i + 1) * 6, L.hy + 4);
    g.lineTo(vx + (i + 1) * (w / n) * 0.55, h);
    g.lineTo(vx + i * (w / n) * 0.55, h);
    g.closePath();
    g.fillStyle = 'rgba(62,158,80,0.45)';
    g.fill();
  }
  // white lane lines running to the target
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.lineCap = 'round';
  for (const f of [-1.05, -0.38, 0.38, 1.05]) {
    g.beginPath();
    g.moveTo(vx + f * 14, L.hy + 6);
    g.lineTo(vx + f * w * 0.62, h + 10);
    g.lineWidth = 3;
    g.stroke();
  }
  // hedges on the horizon
  for (const [fx, rr] of [[0.05, 15], [0.17, 11], [0.3, 13], [0.7, 12], [0.83, 16], [0.95, 12]]) {
    g.beginPath();
    g.arc(w * fx, L.hy + 2, rr, Math.PI, 0);
    g.closePath();
    fillStroke(g, C.grassDark, 2.5);
  }
  // horizon line
  ink(g, 3);
  g.beginPath();
  g.moveTo(0, L.hy + 4);
  g.lineTo(w, L.hy + 4);
  g.stroke();
}

function arrowGlyph(g: G, x: number, y: number, len: number, ang: number, thick: number, fill: string) {
  // right-pointing arrow rotated by ang (screen radians)
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.beginPath();
  g.moveTo(-len / 2, -thick / 2);
  g.lineTo(len / 2 - thick * 1.2, -thick / 2);
  g.lineTo(len / 2 - thick * 1.2, -thick * 1.2);
  g.lineTo(len / 2, 0);
  g.lineTo(len / 2 - thick * 1.2, thick * 1.2);
  g.lineTo(len / 2 - thick * 1.2, thick / 2);
  g.lineTo(-len / 2, thick / 2);
  g.closePath();
  fillStroke(g, fill, 2.5);
  g.restore();
}

const RING_COLORS = ['#FFFFFF', '#FFFFFF', C.sky, C.sky, C.coral, C.coral, C.teal, C.teal, C.sun, C.sun];

function drawTarget(g: G, L: Layout) {
  const { cx, cy, R, base } = L;
  // ground shadow
  g.fillStyle = 'rgba(31,37,68,0.22)';
  g.beginPath();
  g.ellipse(cx, base + 2, R * 0.95, R * 0.14, 0, 0, TAU);
  g.fill();
  // legs
  const lw = Math.max(4, R * 0.1);
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + sx * R * 0.25, cy + R * 0.5);
    g.lineTo(cx + sx * R * 0.62, base);
    ink(g, lw + 4);
    g.stroke();
    g.strokeStyle = C.wood;
    g.lineWidth = lw;
    g.stroke();
  }
  // hard shadow + face
  g.beginPath();
  g.arc(cx, cy + theme.shadowY + 2, R + 2, 0, TAU);
  g.fillStyle = C.ink;
  g.fill();
  const rl = Math.max(1.2, R * 0.025);
  for (let k = 0; k < 10; k++) {
    g.beginPath();
    g.arc(cx, cy, (R * (10 - k)) / 10, 0, TAU);
    g.fillStyle = RING_COLORS[k];
    g.fill();
    ink(g, k === 0 ? Math.max(2, R * 0.04) : rl);
    g.stroke();
  }
  // bullseye dot
  g.beginPath();
  g.arc(cx, cy, R * 0.05, 0, TAU);
  g.fillStyle = '#FFE9A8';
  g.fill();
  ink(g, rl);
  g.stroke();
}

function drawFlag(g: G, v: View, L: Layout) {
  const { w, t } = v;
  const wind = v.wind;
  const side = L.cx + L.R * 1.3 > w - 24 ? -1 : 1;
  const px = L.cx + side * L.R * 1.3;
  const top = L.base - Math.max(60, L.R * 1.35);
  g.beginPath();
  g.moveTo(px, L.base);
  g.lineTo(px, top);
  ink(g, 5);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = 2.5;
  g.stroke();
  const wx = wind.speed * 2 * Math.cos(wind.angle);
  const dir = wx >= 0 ? 1 : -1;
  const len = 10 + Math.abs(wx) * 3.2;
  const droop = Math.max(0, 7 - Math.abs(wx));
  const flutter = 1 + wind.speed * 0.44;
  const pts = 7;
  const top2: [number, number][] = [];
  const bot2: [number, number][] = [];
  for (let i = 0; i <= pts; i++) {
    const f = i / pts;
    const wave = Math.sin(t * (4 + wind.speed * 1.6) - f * 5) * flutter * f;
    const x = px + dir * len * f;
    const y = top + 2 + droop * f * f + wave;
    top2.push([x, y]);
    bot2.push([x, y + 11 * (1 - f * 0.85)]);
  }
  g.beginPath();
  g.moveTo(top2[0][0], top2[0][1]);
  for (const p of top2) g.lineTo(p[0], p[1]);
  for (let i = bot2.length - 1; i >= 0; i--) g.lineTo(bot2[i][0], bot2[i][1]);
  g.closePath();
  fillStroke(g, C.coral, 2.5);
}

function drawSign(g: G, v: View, L: Layout) {
  const side = L.cx + L.R * 1.3 > v.w - 24 ? 1 : -1;
  const x = L.cx + side * L.R * 1.25;
  const y = L.base + 14;
  const label = `${v.end.distance}m`;
  g.font = `700 14px ${FONT}`;
  const tw = g.measureText(label).width + 16;
  g.fillStyle = C.ink;
  roundRect(g, x - tw / 2, y - 10 + 3, tw, 22, 7);
  g.fill();
  roundRect(g, x - tw / 2, y - 10, tw, 22, 7);
  fillStroke(g, C.sand, 2.5);
  text(g, label, x, y + 1, 14, C.ink);
}

function stuckArrow(g: G, sx: number, sy: number, R: number, age: number) {
  const L = Math.max(16, R * 0.55);
  const wob = Math.sin(age * 38) * 0.22 * Math.exp(-age * 6);
  const ang = -1.15 + wob;
  const tx = sx + Math.cos(ang) * L;
  const ty = sy + Math.sin(ang) * L;
  const lw = Math.max(2.5, R * 0.05);
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(tx, ty);
  ink(g, lw + 2.5);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = lw;
  g.stroke();
  // fletching
  const fl = L * 0.3;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(tx + Math.cos(ang + s * 0.7) * fl, ty + Math.sin(ang + s * 0.7) * fl);
    ink(g, lw + 2.5);
    g.stroke();
    g.strokeStyle = C.coral;
    g.lineWidth = lw;
    g.stroke();
  }
  g.beginPath();
  g.arc(sx, sy, Math.max(1.5, lw * 0.5), 0, TAU);
  g.fillStyle = C.ink;
  g.fill();
}

function popText(ring: number) {
  if (ring === 0) return { s: 'Miss', c: C.danger };
  if (ring >= 9) return { s: String(ring), c: C.sun };
  if (ring >= 7) return { s: String(ring), c: C.teal };
  return { s: String(ring), c: '#FFFFFF' };
}

function drawPop(g: G, p: StuckArrow, L: Layout) {
  const a = p.age;
  if (a > 1.2) return;
  const sx = L.cx + p.x * L.R;
  const sy = L.cy - p.y * L.R;
  const sc = a < 0.18 ? 0.4 + (a / 0.18) * 0.9 + Math.sin((a / 0.18) * Math.PI) * 0.25 : 1.3 - Math.min(0.3, (a - 0.18) * 0.4);
  const alpha = a > 0.8 ? Math.max(0, 1 - (a - 0.8) / 0.4) : 1;
  const { s, c } = popText(p.ring);
  g.save();
  g.globalAlpha = alpha;
  g.translate(sx, sy - 26 - a * 34);
  g.scale(sc, sc);
  text(g, s, 0, 0, 34, c, 'center', 7);
  g.restore();
}

function drawParticles(g: G, v: View) {
  const { w, h, t } = v;
  const end = { wind: v.wind };
  const ang = -end.wind.angle; // screen space (y down)
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const sp = 14 + end.wind.speed * 18;
  const len = 5 + end.wind.speed * 3.6;
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (const p of v.particles) {
    const d = t * sp * p.s;
    const x = (((p.x * w + ca * d) % w) + w) % w;
    const y = ((((p.y * 0.62 + 0.12) * h + sa * d + Math.sin(t * 1.3 + p.ph) * 4) % h) + h) % h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + ca * len, y + sa * len);
    g.stroke();
  }
  g.restore();
}

// ---- bow, reticle, flight -------------------------------------------------------
function bowGeom(v: View) {
  const { w, h } = v;
  const cx = w / 2;
  const by = h - 74;
  const span = Math.min(w * 0.46, 170);
  return { cx, by, span, tipY: by - 36 };
}

function drawBow(g: G, v: View, L: Layout, showArrow: boolean) {
  const b = bowGeom(v);
  const pull = v.phase === 'drawing' ? v.draw * 36 : 0;
  const nock = { x: b.cx, y: b.tipY + pull };
  // limbs
  g.beginPath();
  g.moveTo(b.cx - b.span / 2, b.tipY);
  g.quadraticCurveTo(b.cx, b.by + 46, b.cx + b.span / 2, b.tipY);
  ink(g, 13);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = 7;
  g.stroke();
  // string
  g.beginPath();
  g.moveTo(b.cx - b.span / 2, b.tipY);
  g.lineTo(nock.x, nock.y);
  g.lineTo(b.cx + b.span / 2, b.tipY);
  g.strokeStyle = C.ink;
  g.lineWidth = 2.5;
  g.stroke();
  if (!showArrow) return;
  // arrow on the string, pointing toward the reticle
  const rx = L.cx + v.aim.x * L.R;
  const ry = L.cy - v.aim.y * L.R;
  let dx = rx - nock.x;
  let dy = ry - nock.y;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  const alen = Math.min(150, dl * 0.5);
  const tipx = nock.x + dx * alen;
  const tipy = nock.y + dy * alen;
  g.beginPath();
  g.moveTo(nock.x, nock.y);
  g.lineTo(tipx, tipy);
  ink(g, 8);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = 4;
  g.stroke();
  // head
  const ang = Math.atan2(dy, dx);
  g.beginPath();
  g.moveTo(tipx + dx * 14, tipy + dy * 14);
  g.lineTo(tipx + Math.cos(ang + 2.5) * 11, tipy + Math.sin(ang + 2.5) * 11);
  g.lineTo(tipx + Math.cos(ang - 2.5) * 11, tipy + Math.sin(ang - 2.5) * 11);
  g.closePath();
  fillStroke(g, '#DDE3F2', 2.5);
  // fletching
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(nock.x + dx * 4, nock.y + dy * 4);
    g.lineTo(nock.x + dx * 24 + Math.cos(ang + (s * Math.PI) / 2) * 8, nock.y + dy * 24 + Math.sin(ang + (s * Math.PI) / 2) * 8);
    ink(g, 7);
    g.stroke();
    g.strokeStyle = C.coral;
    g.lineWidth = 3.5;
    g.stroke();
  }
}

/** Timer ring geometry: centred on the (lagged) reticle, small, clamped on-screen. */
export function timerCircle(aim: Vec, L: Layout, w: number, h: number) {
  const x = L.cx + aim.x * L.R;
  const y = L.cy - aim.y * L.R;
  return { x, y, r: Math.max(10, Math.min(ringRadius(L.R), x - 6, w - x - 6, y - 6, h - y - 6)) };
}

/** Tight red ring hugging the (lagged) reticle, clamped on-screen, with a thick draining arc (clockwise from 12 o'clock). */
function drawTimer(g: G, v: View, L: Layout) {
  const { x, y, r: rr } = timerCircle(v.aim, L, v.w, v.h);
  const el = v.aimElapsed;
  const left = (1 - el) * AIM_SECS;
  const pulse = left < 1 ? 0.5 + 0.5 * Math.sin(v.t * 16) : 0;
  const red = `rgb(255,${Math.round(90 - 55 * el)},${Math.round(80 - 40 * el)})`;
  g.save();
  g.beginPath();
  g.arc(x, y, rr, 0, TAU);
  g.strokeStyle = 'rgba(232,72,85,0.28)';
  g.lineWidth = 2;
  g.stroke();
  if (el < 1) {
    const a0 = -Math.PI / 2 + TAU * el;
    const a1 = -Math.PI / 2 + TAU;
    const lw = 6 + el * 2 + pulse * 4;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(x, y, rr, a0, a1);
    g.strokeStyle = `rgba(31,37,68,${0.35 + 0.2 * pulse})`;
    g.lineWidth = lw + 3;
    g.stroke();
    g.beginPath();
    g.arc(x, y, rr, a0, a1);
    g.strokeStyle = red;
    g.lineWidth = lw;
    g.stroke();
  }
  g.restore();
}

/** Four short red ticks with an empty centre. */
function drawReticle(g: G, v: View, L: Layout) {
  const x = L.cx + v.aim.x * L.R;
  const y = L.cy - v.aim.y * L.R;
  const span = reticleSpan(L.R) * (0.6 + 0.4 * v.reticleAlpha);
  const outer = span / 2;
  const inner = Math.max(2.5, span * 0.14);
  g.save();
  g.globalAlpha = v.reticleAlpha;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    g.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    g.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
  }
  g.strokeStyle = C.ink;
  g.lineWidth = 5;
  g.stroke();
  g.strokeStyle = v.full && v.aimElapsed > 0.7 ? C.danger : C.coral;
  g.lineWidth = 2.5;
  g.stroke();
  g.restore();
}

function drawMeter(g: G, v: View) {
  const mw = Math.min(180, v.w * 0.5);
  const x = v.w / 2 - mw / 2;
  const y = v.h - 24;
  g.fillStyle = C.ink;
  roundRect(g, x, y + 3, mw, 14, 7);
  g.fill();
  roundRect(g, x, y, mw, 14, 7);
  fillStroke(g, '#FFFFFF', 2.5);
  const frac = v.full ? 1 - v.aimElapsed : v.draw;
  if (frac > 0.01) {
    g.save();
    roundRect(g, x, y, mw, 14, 7);
    g.clip();
    g.fillStyle = v.full ? (v.aimElapsed > 0.7 ? C.danger : C.teal) : C.sun;
    g.fillRect(x, y, Math.max(10, mw * frac), 14);
    g.restore();
    roundRect(g, x, y, mw, 14, 7);
    ink(g, 2.5);
    g.stroke();
  }
  const label = v.full ? `${((1 - v.aimElapsed) * AIM_SECS).toFixed(1)}s` : v.draw >= 1 ? 'FULL DRAW' : 'DRAWING...';
  text(g, label, v.w / 2, y - 12, 13, v.full && v.aimElapsed > 0.7 ? C.danger : C.ink);
}

function drawFlight(g: G, v: View, L: Layout) {
  const f = v.flight!;
  const b = bowGeom(v);
  const S = { x: b.cx, y: b.tipY };
  const I = { x: L.cx + f.impact.x * L.R, y: L.cy - f.impact.y * L.R };
  const pos = (p: number) => {
    const e = 1 - Math.pow(1 - p, 1.8);
    return { x: S.x + (I.x - S.x) * e, y: S.y + (I.y - S.y) * e - Math.sin(Math.PI * e) * v.h * 0.1, e };
  };
  const p0 = pos(f.p);
  const p1 = pos(Math.min(1, f.p + 0.03));
  let dx = p1.x - p0.x;
  let dy = p1.y - p0.y;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  const s = 1 - 0.86 * Math.pow(p0.e, 0.8);
  const len = Math.min(v.h * 0.26, 150) * s;
  const tx = p0.x - dx * len;
  const ty = p0.y - dy * len;
  const lw = Math.max(2, 5 * s);
  g.beginPath();
  g.moveTo(tx, ty);
  g.lineTo(p0.x, p0.y);
  ink(g, lw + 3);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = lw;
  g.stroke();
  const ang = Math.atan2(dy, dx);
  g.beginPath();
  g.moveTo(p0.x + dx * 8 * s, p0.y + dy * 8 * s);
  g.lineTo(p0.x + Math.cos(ang + 2.5) * 8 * s, p0.y + Math.sin(ang + 2.5) * 8 * s);
  g.lineTo(p0.x + Math.cos(ang - 2.5) * 8 * s, p0.y + Math.sin(ang - 2.5) * 8 * s);
  g.closePath();
  fillStroke(g, '#DDE3F2', Math.max(1.5, 2 * s));
  for (const sg of [-1, 1]) {
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(tx + dx * 16 * s + Math.cos(ang + (sg * Math.PI) / 2) * 7 * s, ty + dy * 16 * s + Math.sin(ang + (sg * Math.PI) / 2) * 7 * s);
    ink(g, lw + 2.5);
    g.stroke();
    g.strokeStyle = C.coral;
    g.lineWidth = lw;
    g.stroke();
  }
}

// ---- HUD overlays ---------------------------------------------------------------
function drawWindPanel(g: G, v: View) {
  const { wind, prevWind } = v;
  const p = Math.max(0, Math.min(1, v.windT / 0.7));
  const e = 1 - Math.pow(1 - p, 3);
  const spinning = p < 1;
  const sp = prevWind.speed + (wind.speed - prevWind.speed) * e;
  const ang = wind.angle + (1 - e) * (prevWind.angle - wind.angle + TAU * 1.5);
  const pw = 128;
  const ph = 34;
  const x = v.w / 2 - (pw + 40) / 2;
  const y = 12;
  panel(g, x, y, pw, ph, spinning ? '#FFF1C9' : '#FFFFFF');
  const bump = spinning ? 1 + 0.08 * Math.sin(p * Math.PI * 6) : 1;
  g.save();
  g.translate(x + pw / 2, y + ph / 2 + 1);
  g.scale(bump, bump);
  text(g, `WIND ${sp.toFixed(1)}`, 0, 0, 18, C.ink);
  g.restore();
  // direction icon
  const ix = x + pw + 22;
  const iy = y + ph / 2;
  g.beginPath();
  g.arc(ix, iy + theme.shadowY, 18, 0, TAU);
  g.fillStyle = C.ink;
  g.fill();
  g.beginPath();
  g.arc(ix, iy, 18, 0, TAU);
  fillStroke(g, spinning ? '#FFF1C9' : '#FFFFFF');
  arrowGlyph(g, ix, iy, 22, -ang, 5, C.coral);
}

function drawEndPanel(g: G, v: View) {
  const pw = 84;
  const ph = 58;
  const x = 10;
  const y = 10;
  panel(g, x, y, pw, ph);
  text(g, `End ${v.endIdx + 1}/${ENDS}`, x + pw / 2, y + 13, 12, C.inkSoft);
  text(g, `${v.end.distance}m`, x + pw / 2, y + 31, 20, C.ink);
  for (let i = 0; i < ARROWS_PER_END; i++) {
    const left = i >= v.arrowIdx + (v.phase === 'landed' || v.phase === 'flying' || v.phase === 'finished' ? 1 : 0);
    const px = x + pw / 2 + (i - 1) * 16;
    g.beginPath();
    g.arc(px, y + 48, 4.5, 0, TAU);
    fillStroke(g, left ? C.coral : '#D5D9E8', 2);
  }
}

function drawBanner(g: G, v: View) {
  const p = v.phaseT;
  const a = Math.max(0, Math.min(1, p / 0.25, (BANNER_SECS - p) / 0.3));
  const bw = Math.min(v.w - 40, 300);
  const bh = 150;
  const x = v.w / 2 - bw / 2;
  const y = v.h * 0.3 + (1 - a) * 24;
  g.save();
  g.globalAlpha = a;
  panel(g, x, y, bw, bh, '#FFF6E9');
  text(g, `End ${v.endIdx + 1}`, v.w / 2, y + 38, 40, C.coral, 'center', 0);
  text(g, `${v.end.distance}m`, v.w / 2, y + 82, 30, C.ink);
  const wl = `Wind ${v.wind.speed.toFixed(1)} ${windGlyph(v.wind.angle)}`;
  text(g, wl, v.w / 2, y + 120, 18, C.inkSoft);
  g.restore();
}

export function render(g: G, v: View) {
  const L = layout(v.w, v.h, v.end.distance);
  g.clearRect(0, 0, v.w, v.h);
  drawSky(g, v, L);
  drawGround(g, v, L);
  drawFlag(g, v, L);
  drawTarget(g, L);
  drawSign(g, v, L);
  for (const s of v.stuck) stuckArrow(g, L.cx + s.x * L.R, L.cy - s.y * L.R, L.R, s.age);
  if (v.pop) drawPop(g, v.pop, L);
  drawParticles(g, v);

  const aiming = v.phase === 'drawing';
  if (v.phase !== 'banner' && v.phase !== 'finished') drawBow(g, v, L, aiming || v.phase === 'ready');
  else if (v.phase === 'finished') drawBow(g, v, L, false);
  if (v.phase === 'flying' && v.flight) drawFlight(g, v, L);
  if (aiming && v.reticleAlpha > 0) drawReticle(g, v, L);
  if (aiming) {
    if (v.full) drawTimer(g, v, L);
    drawMeter(g, v);
  }

  drawWindPanel(g, v);
  drawEndPanel(g, v);

  if (v.hint && v.phase === 'ready') {
    const a = 0.6 + 0.4 * Math.sin(v.t * 4);
    g.save();
    g.globalAlpha = a;
    text(g, 'Hold to draw · drag to aim · release to shoot', v.w / 2, v.h * 0.6, 15, '#FFFFFF', 'center', 5);
    g.restore();
  }
  if (v.phase === 'landed' && v.endTotal !== null && v.phaseT > 0.5) {
    const w = 130;
    panel(g, v.w / 2 - w / 2, v.h * 0.62, w, 40, '#FFF6E9');
    text(g, `End ${v.endIdx + 1}: ${v.endTotal} pts`, v.w / 2, v.h * 0.62 + 21, 17, C.ink);
  }
  if (v.phase === 'banner') drawBanner(g, v);
}
