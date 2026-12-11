/** Canvas drawing for Archery. Pure view code: everything it needs arrives in a View. */
import { roundRect, theme } from '../../core/theme';
import { mulberry32 } from '../../core/seed';
import type { EndConfig, Vec, Wind } from './sim';
import { AIM_SECS, arrowAnchor, cameraTransforms, dollyFraction, closeScale, reticleSpan, ringRadius, windGlyph, windTier } from './sim';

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

/** Face radius as a fraction of min(w,h): 11% at 30m down to 7% at 70m+. */
export function faceFraction(distance: number): number {
  return Math.max(0.07, Math.min(0.11, 0.11 - (0.04 * (distance - 30)) / 40));
}

/** Far, small target just below the horizon; farther ends are smaller. */
export function layout(w: number, h: number, distance: number): Layout {
  const R = faceFraction(distance) * Math.min(w, h);
  const hy = h * 0.34;
  const cy = hy + R * 0.1;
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
  /** Camera dolly progress: 0 far view, rises with the arrow's flight, 1 at the close-up (held after impact). */
  camP: number;
  /** Hit point (tu) the chase camera tracks during flight + hold. */
  camImpact: Vec;
  /** Reload bow flourish slide 0 (hidden) .. 1 (in). */
  bowSlide: number;
  /** 1 -> 0 over ~0.12s right after the hard cut back to the far view. */
  cutFlash: number;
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

/** Current camera scale; fixed-px outlines are eased by sqrt so zoomed outlines stay cartoon-thin. */
let camS = 1;

function ink(g: G, lw: number = theme.outline) {
  g.strokeStyle = C.ink;
  g.lineWidth = lw / Math.sqrt(camS);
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

/** Background layer (parallax): hills, hedges, horizon, and a grass base so no gaps show. */
function drawHills(g: G, v: View, L: Layout) {
  const { w, h } = v;
  g.fillStyle = C.grass;
  g.fillRect(-w * 0.5, L.hy + 4, w * 2, h * 2);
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

/** Foreground ground: grass field and converging lanes (scales with the dolly). */
function drawField(g: G, v: View, L: Layout) {
  const { w, h } = v;
  g.fillStyle = C.grass;
  g.fillRect(-w, L.hy + 4, w * 3, h * 3);
  // converging lane stripes: they meet at a vanishing point at the target's base
  const vx = w / 2;
  const vy = L.base;
  const n = 8;
  for (let i = -n; i < n; i += 2) {
    g.beginPath();
    g.moveTo(vx + i * 2, vy);
    g.lineTo(vx + (i + 1) * 2, vy);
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
    g.moveTo(vx + f * 6, vy);
    g.lineTo(vx + f * w * 0.62, h + 10);
    g.lineWidth = 3 / Math.sqrt(camS);
    g.stroke();
  }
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
  const k = L.R / 40;
  const top = L.base - L.R * 2.2;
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
  const len = (10 + Math.abs(wx) * 3.2) * k;
  const droop = Math.max(0, 7 - Math.abs(wx)) * k;
  const flutter = 1 + wind.speed * 0.44;
  const pts = 7;
  const top2: [number, number][] = [];
  const bot2: [number, number][] = [];
  for (let i = 0; i <= pts; i++) {
    const f = i / pts;
    const wave = Math.sin(t * (4 + wind.speed * 1.6) - f * 5) * flutter * f * k;
    const x = px + dir * len * f;
    const y = top + 2 + droop * f * f + wave;
    top2.push([x, y]);
    bot2.push([x, y + 11 * k * (1 - f * 0.85)]);
  }
  g.beginPath();
  g.moveTo(top2[0][0], top2[0][1]);
  for (const p of top2) g.lineTo(p[0], p[1]);
  for (let i = bot2.length - 1; i >= 0; i--) g.lineTo(bot2[i][0], bot2[i][1]);
  g.closePath();
  fillStroke(g, C.coral, 2.5);
}

/** Arrow stuck in the face, seen end-on: nock dot with a coral fletching cross. */
function stuckArrow(g: G, sx: number, sy: number, R: number, age: number) {
  const arm = Math.max(2.5, R * 0.085);
  const wob = Math.sin(age * 38) * 0.25 * Math.exp(-age * 6);
  g.save();
  g.translate(sx, sy);
  g.rotate(Math.PI / 4 + wob);
  g.lineCap = 'round';
  g.beginPath();
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    g.moveTo(Math.cos(a) * arm * 0.2, Math.sin(a) * arm * 0.2);
    g.lineTo(Math.cos(a) * arm, Math.sin(a) * arm);
  }
  ink(g, Math.max(1.5, arm * 0.4));
  g.stroke();
  g.strokeStyle = C.coral;
  g.lineWidth = Math.max(1, arm * 0.26);
  g.stroke();
  g.restore();
  g.beginPath();
  g.arc(sx, sy, Math.max(1.2, arm * 0.24), 0, TAU);
  fillStroke(g, C.wood, Math.max(1, arm * 0.1));
}

/** Pale pink/white flash disc at the hit spot: pulses and fades over ~0.3s. */
function impactFlash(g: G, sx: number, sy: number, R: number, age: number) {
  if (age > 0.3) return;
  const k = age / 0.3;
  const r = R * (0.1 + 0.14 * Math.sin(k * Math.PI * 0.9) + 0.04 * k);
  g.save();
  g.globalAlpha = 0.9 * (1 - k);
  g.beginPath();
  g.arc(sx, sy, Math.max(4, r), 0, TAU);
  g.fillStyle = '#FFE3EE';
  g.fill();
  g.restore();
}

function popText(ring: number) {
  if (ring === 0) return { s: 'Miss', c: C.danger };
  if (ring >= 9) return { s: String(ring), c: C.sun };
  if (ring >= 7) return { s: String(ring), c: C.teal };
  return { s: String(ring), c: '#FFFFFF' };
}

function drawPop(g: G, p: StuckArrow, v: View, L: Layout, cam: { a: number; e: number; f: number }) {
  const a = p.age;
  if (a > 1.2) return;
  let sx = cam.e + cam.a * (L.cx + p.x * L.R);
  let sy = cam.f + cam.a * (L.cy - p.y * L.R);
  sx = Math.max(40, Math.min(v.w - 40, sx));
  sy = Math.max(70, Math.min(v.h - 60, sy));
  const sc = a < 0.18 ? 0.4 + (a / 0.18) * 0.9 + Math.sin((a / 0.18) * Math.PI) * 0.25 : 1.3 - Math.min(0.3, (a - 0.18) * 0.4);
  const k = a / 1.2;
  const alpha = 1 - k * k;
  const { s, c } = popText(p.ring);
  const label = p.ring === 0 ? s : `+${s}`;
  g.save();
  g.globalAlpha = alpha;
  g.translate(sx, sy - 34 - a * 42);
  g.scale(sc, sc);
  text(g, label, 0, 0, p.ring === 0 ? 40 : 48, c, 'center', 8);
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
/** Reload flourish: a tall recurve limb on the right edge with grip wrap, string and a nocked arrow tip. */
function drawReloadBow(g: G, v: View) {
  const sl = v.bowSlide;
  if (sl <= 0.01) return;
  const { w, h } = v;
  const e = 1 - Math.pow(1 - sl, 3);
  g.save();
  g.translate((1 - e) * w * 0.4, 0);
  const x0 = w * 1.0;
  const top = { x: x0 - 8, y: h * 0.3 };
  const bot = { x: x0 - 8, y: h * 0.9 };
  const midx = w * 0.8;
  const midy = (top.y + bot.y) / 2;
  const limb = () => {
    g.beginPath();
    g.moveTo(top.x + 2, top.y - 16);
    g.quadraticCurveTo(top.x - 12, top.y - 2, top.x - 10, top.y + 10); // recurve tip
    g.quadraticCurveTo(midx - 20, top.y + (midy - top.y) * 0.8, midx, midy);
    g.quadraticCurveTo(midx - 20, bot.y - (bot.y - midy) * 0.8, bot.x - 10, bot.y - 10);
    g.quadraticCurveTo(bot.x - 12, bot.y + 2, bot.x + 2, bot.y + 16);
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  limb();
  g.strokeStyle = C.ink;
  g.lineWidth = 19;
  g.stroke();
  limb();
  g.strokeStyle = C.wood;
  g.lineWidth = 12;
  g.stroke();
  // grip wrap
  g.beginPath();
  g.moveTo(midx + 2, midy - 38);
  g.lineTo(midx + 2, midy + 38);
  g.strokeStyle = C.ink;
  g.lineWidth = 24;
  g.stroke();
  g.strokeStyle = '#7A4B2A';
  g.lineWidth = 17;
  g.stroke();
  g.strokeStyle = C.ink;
  g.lineWidth = 2;
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(midx - 6, midy + i * 10);
    g.lineTo(midx + 10, midy + i * 10 + 4);
    g.stroke();
  }
  // string (thin) and nocked arrow
  const nock = { x: x0 + 14, y: midy };
  g.beginPath();
  g.moveTo(top.x + 2, top.y - 16);
  g.lineTo(nock.x - 22, nock.y);
  g.lineTo(bot.x + 2, bot.y + 16);
  g.strokeStyle = C.ink;
  g.lineWidth = 2;
  g.stroke();
  const tipx = midx - w * 0.2;
  const tipy = midy - 26;
  g.beginPath();
  g.moveTo(nock.x - 22, nock.y);
  g.lineTo(tipx, tipy);
  g.strokeStyle = C.ink;
  g.lineWidth = 8;
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = 4;
  g.stroke();
  const ang = Math.atan2(tipy - nock.y, tipx - (nock.x - 22));
  g.beginPath();
  g.moveTo(tipx + Math.cos(ang) * 16, tipy + Math.sin(ang) * 16);
  g.lineTo(tipx + Math.cos(ang + 2.5) * 11, tipy + Math.sin(ang + 2.5) * 11);
  g.lineTo(tipx + Math.cos(ang - 2.5) * 11, tipy + Math.sin(ang - 2.5) * 11);
  g.closePath();
  fillStroke(g, '#DDE3F2', 2.5);
  g.restore();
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

/**
 * The arrow seen from behind during the dolly: a short shaft with a red fletching cross on the
 * centre line below the target, drifting up to the impact point and shrinking slightly.
 */
function drawFlight(g: G, v: View, L: Layout, cam: { a: number; e: number; f: number }) {
  // chase cam: the arrow is pinned on screen at a constant size; the world moves around it
  void L;
  void cam;
  const A = arrowAnchor(v.w, v.h);
  const settle = 1 - v.flight!.p; // tiny in-flight wobble that settles so the tip lands exactly on the hit
  const sc = 0.62;
  const arm = 15 * sc;
  const shaft = 44 * sc;
  const x = A.x + Math.sin(v.t * 42) * 1.2 * settle;
  // the tip sits on the anchor (where the hit point converges); the nock end is nearer the viewer, below
  const y = A.y + shaft + 1.5 * Math.sin(v.t * 30) * settle;
  // shaft goes away from the viewer (up the screen)
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - shaft);
  ink(g, 7 * sc + 3);
  g.stroke();
  g.strokeStyle = C.wood;
  g.lineWidth = 7 * sc;
  g.stroke();
  // fletching cross at the nock end
  g.beginPath();
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * arm, y + Math.sin(a) * arm);
  }
  ink(g, 8 * sc + 3);
  g.stroke();
  g.strokeStyle = C.danger;
  g.lineWidth = 8 * sc;
  g.stroke();
  g.beginPath();
  g.arc(x, y, 4 * sc, 0, TAU);
  fillStroke(g, C.wood, 1.5);
}

// ---- HUD overlays ---------------------------------------------------------------
const WIND_TIER_COLOR = { low: '#8C93B5', mid: '#F2A100', high: '#E03A48' } as const;

function drawWindPanel(g: G, v: View, L: Layout) {
  const { wind, prevWind } = v;
  const p = Math.max(0, Math.min(1, v.windT / 0.7));
  const e = 1 - Math.pow(1 - p, 3);
  const spinning = p < 1;
  const sp = prevWind.speed + (wind.speed - prevWind.speed) * e;
  const ang = wind.angle + (1 - e) * (prevWind.angle - wind.angle + TAU * 1.5);
  const pw = 128;
  const ph = 34;
  const x = v.w / 2 - (pw + 40) / 2;
  const y = Math.max(8, L.cy - L.R - 14 - ph - theme.shadowY);
  panel(g, x, y, pw, ph, spinning ? '#FFF1C9' : '#FFFFFF');
  const bump = spinning ? 1 + 0.08 * Math.sin(p * Math.PI * 6) : 1;
  text(g, 'WIND', x + 12, y + ph / 2 + 1, 14, C.inkSoft, 'left');
  g.save();
  g.translate(x + pw - 12, y + ph / 2 + 1);
  g.scale(bump, bump);
  text(g, sp.toFixed(1), 0, 0, 22, WIND_TIER_COLOR[windTier(sp)], 'right', 3);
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

/** Distance tag in the bottom-left corner. */
function drawDistanceTag(g: G, v: View) {
  const w = 66;
  const h = 32;
  const x = 12;
  const y = v.h - h - 12 - theme.shadowY;
  panel(g, x, y, w, h, C.danger);
  text(g, `${v.end.distance}m`, x + w / 2, y + h / 2 + 1, 20, '#FFFFFF');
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
  const cams = cameraTransforms(v.camP, v.end.distance, L.R, L.cx, L.cy, L.hy, v.w, v.h, {
    x: L.cx + v.camImpact.x * L.R,
    y: L.cy - v.camImpact.y * L.R,
  });
  const cam = cams.main;
  g.clearRect(0, 0, v.w, v.h);

  // ---- background (sky, hills): small parallax scale about the horizon centre ----
  g.save();
  g.translate(cams.bg.e, cams.bg.f);
  g.scale(cams.bg.a, cams.bg.a);
  camS = cams.bg.a;
  drawSky(g, v, L);
  drawHills(g, v, L);
  g.restore();

  // ---- foreground (ground, target, flag): full dolly scale about the target ----
  g.save();
  g.translate(cam.e, cam.f);
  g.scale(cam.a, cam.a);
  camS = cam.a;
  drawField(g, v, L);
  drawFlag(g, v, L);
  drawTarget(g, L);
  for (const s of v.stuck) stuckArrow(g, L.cx + s.x * L.R, L.cy - s.y * L.R, L.R, s.age);
  if (v.pop) impactFlash(g, L.cx + v.pop.x * L.R, L.cy - v.pop.y * L.R, L.R, v.pop.age);
  g.restore();
  camS = 1;

  drawParticles(g, v);
  if (v.pop) drawPop(g, v.pop, v, L, cam);

  const aiming = v.phase === 'drawing';
  drawReloadBow(g, v);
  if (v.phase === 'flying' && v.flight) drawFlight(g, v, L, cam);
  if (aiming && v.reticleAlpha > 0) drawReticle(g, v, L);
  if (aiming) {
    if (v.full) drawTimer(g, v, L);
    drawMeter(g, v);
  }

  g.save();
  g.globalAlpha = 1 - dollyFraction(v.camP, v.end.distance, closeScale(L.R, v.w, v.h));
  drawWindPanel(g, v, L);
  g.restore();
  drawDistanceTag(g, v);

  if (v.hint && v.phase === 'ready') {
    const a = 0.6 + 0.4 * Math.sin(v.t * 4);
    g.save();
    g.globalAlpha = a;
    text(g, 'Hold to draw · drag to aim · release to shoot', v.w / 2, v.h * 0.66, 15, '#FFFFFF', 'center', 5);
    g.restore();
  }
  if (v.phase === 'landed' && v.endTotal !== null && v.phaseT > 0.5) {
    const w = 140;
    const y = v.h * 0.84;
    panel(g, v.w / 2 - w / 2, y, w, 40, '#FFF6E9');
    text(g, `End ${v.endIdx + 1}: ${v.endTotal} pts`, v.w / 2, y + 21, 17, C.ink);
  }
  if (v.phase === 'banner') drawBanner(g, v);
  if (v.cutFlash > 0) {
    g.fillStyle = `rgba(255,255,255,${0.65 * v.cutFlash})`;
    g.fillRect(0, 0, v.w, v.h);
  }
}
