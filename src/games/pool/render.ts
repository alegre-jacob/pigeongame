import { roundRect, theme } from '../../core/theme';
import { BALL_R, POCKETS, RUBBER, TABLE_H, TABLE_W } from './physics';
import type { Group } from './table';
import type { Ball } from './physics';

const C = theme.color;
const INK = C.ink;

export const FELT = '#4FBF74';
export const FELT_DARK = '#3E9E5C';
export const CUSHION = '#2F8450';

export const BALL_COLORS = [C.sun, C.sky, C.coral, C.grape, '#FF9F43', C.teal, '#B5543A'];
export const ballColor = (id: number) => (id === 8 ? INK : BALL_COLORS[((id - 1) % 8) % 7]);
export const isStripe = (id: number) => id >= 9;

export interface Layout {
  W: number;
  H: number;
  sc: number;
  /** playfield origin (px) */
  tx: number;
  ty: number;
  tw: number;
  th: number;
  rail: number;
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  /** the tall slot on the left that holds the pull-back cue stick */
  slot: { x: number; top: number; bottom: number; w: number };
  spin: { x: number; y: number; r: number };
  trayY: number;
}

export function computeLayout(W: number, H: number): Layout {
  const topPad = 46;
  const bottomPad = 58;
  const gut = 44;
  const rail = 17;
  const sc = Math.min((W - 2 * gut - 2 * rail) / TABLE_W, (H - topPad - bottomPad - 2 * rail) / TABLE_H, 4.2);
  const tw = TABLE_W * sc;
  const th = TABLE_H * sc;
  const fw = tw + 2 * rail;
  const fh = th + 2 * rail;
  const fx = (W - fw) / 2;
  const fy = topPad + (H - topPad - bottomPad - fh) / 2;
  const tx = fx + rail;
  const ty = fy + rail;
  return {
    W, H, sc, tx, ty, tw, th, rail, fx, fy, fw, fh,
    // 2/3 of the old size (playtest: it was too big), centred beside the table
    slot: { x: Math.max(19, fx - 24), top: ty + th * (0.5 - 0.313), bottom: ty + th * (0.5 + 0.313), w: 31 },
    spin: { x: Math.min(W - 22, fx + fw + 24), y: ty + th * 0.18, r: 19 },
    trayY: fy + fh + 30,
  };
}

export const px = (L: Layout, x: number) => L.tx + x * L.sc;
export const py = (L: Layout, y: number) => L.ty + y * L.sc;

export function drawBackground(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(31,37,68,0.05)';
  for (let y = 12; y < H; y += 28) for (let x = ((y / 28) % 2) * 14 + 6; x < W; x += 28) {
    g.beginPath();
    g.arc(x, y, 1.6, 0, Math.PI * 2);
    g.fill();
  }
}

export function drawTable(g: CanvasRenderingContext2D, L: Layout, called: number | null, callMode: boolean, t: number) {
  // sticker shadow
  g.fillStyle = INK;
  roundRect(g, L.fx, L.fy + theme.shadowY + 1, L.fw, L.fh, 22);
  g.fill();
  // wood frame
  roundRect(g, L.fx, L.fy, L.fw, L.fh, 22);
  g.fillStyle = C.wood;
  g.fill();
  g.lineWidth = theme.outline;
  g.strokeStyle = INK;
  g.stroke();
  // diamonds on the wood
  g.fillStyle = C.sand;
  for (let i = 1; i < 8; i++) {
    const y = L.ty + (L.th * i) / 8;
    if (i === 4) continue;
    for (const x of [L.fx + L.rail * 0.4, L.fx + L.fw - L.rail * 0.4]) {
      g.beginPath();
      g.arc(x, y, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let i = 1; i < 4; i++) {
    const x = L.tx + (L.tw * i) / 4;
    for (const y of [L.fy + L.rail * 0.4, L.fy + L.fh - L.rail * 0.4]) {
      g.beginPath();
      g.arc(x, y, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  // felt
  g.fillStyle = FELT;
  g.fillRect(L.tx, L.ty, L.tw, L.th);
  // felt weave stripes
  g.save();
  g.beginPath();
  g.rect(L.tx, L.ty, L.tw, L.th);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < L.th; y += 26) g.fillRect(L.tx, L.ty + y, L.tw, 13);
  // head string + foot spot
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 1.5;
  g.setLineDash([5, 5]);
  g.beginPath();
  g.moveTo(L.tx, py(L, TABLE_H * 0.75));
  g.lineTo(L.tx + L.tw, py(L, TABLE_H * 0.75));
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.arc(px(L, TABLE_W / 2), py(L, TABLE_H * 0.25), 2.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // cushion rubber: straight along each rail, ending in the short angled cuts that lead into the round holes
  const P = (x: number, y: number): [number, number] => [px(L, x), py(L, y)];
  const h = 11; // rubber thickness (px)
  g.lineJoin = 'round';
  for (const rb of RUBBER) {
    const [ta, ea, eb, tb] = rb.chain.map(([x, y]) => P(x, y));
    g.beginPath();
    g.moveTo(ta[0], ta[1]);
    g.lineTo(ea[0], ea[1]);
    g.lineTo(eb[0], eb[1]);
    g.lineTo(tb[0], tb[1]);
    g.lineTo(tb[0] + rb.nx * h, tb[1] + rb.ny * h);
    g.lineTo(ta[0] + rb.nx * h, ta[1] + rb.ny * h);
    g.closePath();
    g.fillStyle = CUSHION;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = INK;
    g.stroke();
    // light highlight along the face so it reads as rubber
    g.beginPath();
    g.moveTo(ea[0] + rb.nx * 3.5, ea[1] + rb.ny * 3.5);
    g.lineTo(eb[0] + rb.nx * 3.5, eb[1] + rb.ny * 3.5);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 1.5;
    g.stroke();
  }
  // round holes: clean dark circles with a soft inner shadow
  POCKETS.forEach((p, i) => {
    const hx = px(L, p.x);
    const hy = py(L, p.y);
    const r = p.r * L.sc;
    g.beginPath();
    g.arc(hx, hy, r, 0, Math.PI * 2);
    g.fillStyle = '#0d1030';
    g.fill();
    const gr = g.createRadialGradient(hx - p.ax * r * 0.25, hy - p.ay * r * 0.25, r * 0.15, hx, hy, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.9)');
    gr.addColorStop(0.7, 'rgba(10,14,40,0.2)');
    gr.addColorStop(1, 'rgba(60,70,120,0.45)');
    g.fillStyle = gr;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = INK;
    g.stroke();
    if (callMode) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 + i);
      g.beginPath();
      g.arc(hx, hy, r + 3 + pulse * 3, 0, Math.PI * 2);
      g.lineWidth = 3;
      g.strokeStyle = called === i ? C.sun : `rgba(255,255,255,${0.55 + pulse * 0.4})`;
      g.stroke();
    }
    if (called === i) {
      g.beginPath();
      g.arc(hx, hy, r + 3, 0, Math.PI * 2);
      g.lineWidth = 4;
      g.strokeStyle = C.sun;
      g.stroke();
      g.fillStyle = C.sun;
      g.font = `800 ${Math.round(r * 1.1)}px ${theme.font.display}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('8', hx, hy + 1);
    }
  });
  void FELT_DARK;
}

/** Cartoon ball. (x,y) px centre, r px radius. */
export function drawBallFlat(g: CanvasRenderingContext2D, x: number, y: number, r: number, id: number, alpha = 1, spinAngle = 0) {
  g.save();
  g.globalAlpha = alpha;
  // soft drop shadow
  g.fillStyle = 'rgba(31,37,68,0.28)';
  g.beginPath();
  g.ellipse(x + r * 0.12, y + r * 0.2 + 1, r, r * 0.95, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = id === 0 ? '#FFFFFF' : isStripe(id) ? '#FFFFFF' : ballColor(id);
  g.fill();
  if (isStripe(id)) {
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.clip();
    g.translate(x, y);
    g.rotate(spinAngle);
    g.fillStyle = ballColor(id);
    g.fillRect(-r, -r * 0.62, r * 2, r * 1.24);
    g.restore();
  }
  if (id !== 0) {
    g.beginPath();
    g.arc(x, y, r * 0.5, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.fillStyle = INK;
    g.font = `800 ${Math.max(7, r * 0.75)}px ${theme.font.display}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(id), x, y + r * 0.05);
  }
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.stroke();
  // shine
  g.beginPath();
  g.arc(x - r * 0.4, y - r * 0.42, r * 0.2, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.restore();
}

export function drawAimGuide(
  g: CanvasRenderingContext2D, L: Layout,
  cue: { x: number; y: number }, angle: number,
  hit: { gx: number; gy: number; hitId: number | null; ox: number; oy: number; cx: number; cy: number; cueKeep: number },
  alpha: number,
  illegal = false,
) {
  const r = BALL_R * L.sc;
  const x0 = px(L, cue.x);
  const y0 = py(L, cue.y);
  const x1 = px(L, hit.gx);
  const y1 = py(L, hit.gy);
  g.save();
  g.globalAlpha = alpha;
  g.lineCap = 'round';
  const line = (ax: number, ay: number, bx: number, by: number, w: number) => {
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.strokeStyle = 'rgba(31,37,68,0.35)';
    g.lineWidth = w + 2.5;
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = w;
    g.stroke();
  };
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  line(x0 + ux * r, y0 + uy * r, x1, y1, 2);
  const bad = illegal && hit.hitId !== null;
  g.beginPath();
  g.arc(x1, y1, r, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(31,37,68,0.35)';
  g.lineWidth = 4.5;
  g.stroke();
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.stroke();
  if (bad) {
    // X through the ghost ball: you may not hit this ball first
    const k = r * 0.62;
    g.beginPath();
    g.moveTo(x1 - k, y1 - k);
    g.lineTo(x1 + k, y1 + k);
    g.moveTo(x1 + k, y1 - k);
    g.lineTo(x1 - k, y1 + k);
    g.strokeStyle = INK;
    g.lineWidth = 5.5;
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
  }
  if (hit.hitId !== null && !bad) {
    const ol = 34 * L.sc * 0.5;
    const ocx = x1 + hit.ox * 2 * r;
    const ocy = y1 + hit.oy * 2 * r;
    line(ocx + hit.ox * r, ocy + hit.oy * r, ocx + hit.ox * (r + ol), ocy + hit.oy * (r + ol), 2);
    if (hit.cueKeep > 0.08) {
      const cl = 22 * L.sc * 0.5 * hit.cueKeep + 6;
      line(x1 + hit.cx * r, y1 + hit.cy * r, x1 + hit.cx * (r + cl), y1 + hit.cy * (r + cl), 1.6);
    }
  } else {
    // short rebound hint off the rail
    const rx = ux * 0;
    void rx;
  }
  g.restore();
}

export function drawCue(g: CanvasRenderingContext2D, L: Layout, cue: { x: number; y: number }, angle: number, gapPx: number, alpha: number) {
  const x = px(L, cue.x);
  const y = py(L, cue.y);
  const ux = -Math.cos(angle);
  const uy = -Math.sin(angle);
  const nx = -uy;
  const ny = ux;
  const len = 82 * L.sc;
  const w0 = 2.4;
  const w1 = 5.2;
  const sx = x + ux * gapPx;
  const sy = y + uy * gapPx;
  const ex = sx + ux * len;
  const ey = sy + uy * len;
  const poly = (t0: number, t1: number, fill: string) => {
    const a = w0 + (w1 - w0) * t0;
    const b = w0 + (w1 - w0) * t1;
    const ax = sx + ux * len * t0;
    const ay = sy + uy * len * t0;
    const bx = sx + ux * len * t1;
    const by = sy + uy * len * t1;
    g.beginPath();
    g.moveTo(ax + nx * a, ay + ny * a);
    g.lineTo(bx + nx * b, by + ny * b);
    g.lineTo(bx - nx * b, by - ny * b);
    g.lineTo(ax - nx * a, ay - ny * a);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  g.save();
  g.globalAlpha = alpha;
  g.lineJoin = 'round';
  // outline pass
  g.beginPath();
  g.moveTo(sx + nx * w0, sy + ny * w0);
  g.lineTo(ex + nx * w1, ey + ny * w1);
  g.lineTo(ex - nx * w1, ey - ny * w1);
  g.lineTo(sx - nx * w0, sy - ny * w0);
  g.closePath();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  // same colours as the power cue on the left: cream shaft, navy butt, blue tip
  poly(0, 1, '#F4E6C8');
  poly(0.6, 1, '#3A3F66');
  poly(0.595, 0.615, INK);
  poly(0, 0.012, C.sky);
  poly(0.012, 0.03, '#fff');
  g.restore();
}

export function drawGroupPill(g: CanvasRenderingContext2D, x: number, y: number, group: Group, phaseEight: boolean) {
  const label = phaseEight ? 'The 8' : group === 'solids' ? 'Solids' : 'Stripes';
  const w = 98;
  const h = 30;
  g.fillStyle = INK;
  roundRect(g, x, y + 3, w, h, 15);
  g.fill();
  roundRect(g, x, y, w, h, 15);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  const icon = phaseEight ? 8 : group === 'solids' ? 3 : 11;
  drawBallFlat(g, x + 17, y + h / 2, 10, icon, 1);
  g.fillStyle = INK;
  g.font = `700 14px ${theme.font.display}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(label, x + 33, y + h / 2 + 1);
}

export function drawTray(g: CanvasRenderingContext2D, L: Layout, own: number[], remaining: number[], eight: 'none' | 'cleared' | 'missed' | 'early', phaseEight: boolean, pop: Record<number, number>) {
  const r = 11;
  const gap = 5;
  const ids = [...own, 8];
  const total = ids.length * (2 * r + gap) - gap;
  let x = L.W / 2 - total / 2 + r;
  const y = L.trayY;
  g.fillStyle = INK;
  roundRect(g, x - r - 10, y - r - 7 + 3, total + 20, 2 * r + 14, r + 7);
  g.fill();
  roundRect(g, x - r - 10, y - r - 7, total + 20, 2 * r + 14, r + 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  for (const id of ids) {
    const down = id === 8 ? eight === 'cleared' : !remaining.includes(id);
    const p = pop[id] ?? 0;
    const rr = r * (1 + p * 0.35);
    if (down) drawBallFlat(g, x, y, rr, id, 1);
    else {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = id === 8 && !phaseEight ? 'rgba(31,37,68,0.06)' : 'rgba(31,37,68,0.10)';
      g.fill();
      g.setLineDash([3, 3]);
      g.lineWidth = 1.6;
      g.strokeStyle = id === 8 && phaseEight ? C.coral : 'rgba(31,37,68,0.4)';
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(31,37,68,0.35)';
      g.font = `700 ${r * 0.9}px ${theme.font.display}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(id), x, y + 1);
    }
    x += 2 * r + gap;
  }
}

/** The stick is exactly as long as the box; pulling slides it down and out of the bottom (clipped). */
export function stickGeom(L: Layout) {
  const h = L.slot.bottom - L.slot.top;
  return { len: h, rest: L.slot.top, travel: h * 0.86 };
}

/** Fixed-size grey box with a cue inside. Drag DOWN to pull back: the stick slides out of the bottom edge. */
export function drawPowerStick(g: CanvasRenderingContext2D, L: Layout, power: number, enabled: boolean, _active: boolean, _t: number) {
  void _active;
  void _t;
  const s = L.slot;
  const { len, travel } = stickGeom(L);
  const bx = s.x - s.w / 2;
  const h = s.bottom - s.top;
  const rad = 14;
  g.save();
  g.globalAlpha = enabled ? 1 : 0.4;
  // sticker shadow + box
  g.fillStyle = INK;
  roundRect(g, bx, s.top + 3, s.w, h, rad);
  g.fill();
  roundRect(g, bx, s.top, s.w, h, rad);
  g.fillStyle = '#D8DBE6';
  g.fill();
  // everything inside is clipped to the box
  g.save();
  roundRect(g, bx, s.top, s.w, h, rad);
  g.clip();
  // power tint behind the stick
  if (power > 0.005) {
    const grad = g.createLinearGradient(0, s.top, 0, s.bottom);
    grad.addColorStop(0, C.sun);
    grad.addColorStop(1, C.coral);
    g.globalAlpha *= 0.35 + 0.25 * power;
    g.fillStyle = grad;
    g.fillRect(bx, s.top, s.w, h * (0.15 + 0.85 * power));
    g.globalAlpha = enabled ? 1 : 0.4;
  }
  // the stick, same length as the box, tip up; offset down by the pull
  const y0 = s.top + power * travel;
  const wTip = 3.5;
  const wButt = 8;
  const sx = s.x;
  const quad = (a: number, b: number, fill: string) => {
    const ya = y0 + len * a;
    const yb = y0 + len * b;
    const wa = wTip + (wButt - wTip) * a;
    const wb = wTip + (wButt - wTip) * b;
    g.beginPath();
    g.moveTo(sx - wa, ya);
    g.lineTo(sx + wa, ya);
    g.lineTo(sx + wb, yb);
    g.lineTo(sx - wb, yb);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(sx - wTip, y0);
  g.lineTo(sx + wTip, y0);
  g.lineTo(sx + wButt, y0 + len);
  g.lineTo(sx - wButt, y0 + len);
  g.closePath();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  quad(0, 1, '#F4E6C8');
  quad(0.6, 1, '#3A3F66');
  quad(0.595, 0.615, INK);
  quad(0, 0.012, C.sky);
  quad(0.012, 0.03, '#fff');
  // faint divider bands across the full width (about 6 sections), over the stick like tick bands
  g.strokeStyle = 'rgba(31,37,68,0.28)';
  g.lineWidth = 1.5;
  for (let i = 1; i < 6; i++) {
    const yy = s.top + (h * i) / 6;
    g.beginPath();
    g.moveTo(bx, yy);
    g.lineTo(bx + s.w, yy);
    g.stroke();
  }
  g.restore();
  // outline last so the clip edge is crisp
  roundRect(g, bx, s.top, s.w, h, rad);
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.font = `700 10px ${theme.font.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('PULL', s.x, s.bottom + 14);
  g.restore();
}

export function drawSpinButton(g: CanvasRenderingContext2D, L: Layout, spin: { x: number; y: number }, enabled: boolean) {
  const { x, y, r } = L.spin;
  g.save();
  g.globalAlpha = enabled ? 1 : 0.4;
  g.fillStyle = INK;
  g.beginPath();
  g.arc(x, y + 3, r + 1, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  g.beginPath();
  g.arc(x + spin.x * r * 0.62, y - spin.y * r * 0.62, 4.6, 0, Math.PI * 2);
  g.fillStyle = C.danger;
  g.fill();
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = INK;
  g.font = `700 10px ${theme.font.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SPIN', x, y + r + 14);
  g.restore();
}

export interface SpinModalRect {
  cx: number;
  cy: number;
  r: number;
  done: { x: number; y: number; w: number; h: number };
  reset: { x: number; y: number; w: number; h: number };
}

export function spinModalRect(W: number, H: number): SpinModalRect {
  const r = Math.min(110, W * 0.28);
  const cx = W / 2;
  const cy = H * 0.4;
  return {
    cx, cy, r,
    done: { x: cx + 6, y: cy + r + 28, w: 90, h: 40 },
    reset: { x: cx - 96, y: cy + r + 28, w: 90, h: 40 },
  };
}

export function drawSpinModal(g: CanvasRenderingContext2D, W: number, H: number, spin: { x: number; y: number }) {
  const m = spinModalRect(W, H);
  g.fillStyle = 'rgba(31,37,68,0.55)';
  g.fillRect(0, 0, W, H);
  g.fillStyle = INK;
  g.beginPath();
  g.arc(m.cx, m.cy + 4, m.r + 2, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(m.cx, m.cy, m.r, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = INK;
  g.stroke();
  g.strokeStyle = 'rgba(31,37,68,0.18)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(m.cx - m.r, m.cy);
  g.lineTo(m.cx + m.r, m.cy);
  g.moveTo(m.cx, m.cy - m.r);
  g.lineTo(m.cx, m.cy + m.r);
  g.stroke();
  g.beginPath();
  g.arc(m.cx, m.cy, m.r * 0.5, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = C.inkSoft;
  g.font = `700 12px ${theme.font.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('TOP', m.cx, m.cy - m.r + 14);
  g.fillText('BACK', m.cx, m.cy + m.r - 14);
  g.fillText('L', m.cx - m.r + 12, m.cy);
  g.fillText('R', m.cx + m.r - 12, m.cy);
  g.beginPath();
  g.arc(m.cx + spin.x * m.r * 0.86, m.cy - spin.y * m.r * 0.86, 11, 0, Math.PI * 2);
  g.fillStyle = C.danger;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `700 15px ${theme.font.display}`;
  g.fillText('Drag the dot to set spin', m.cx, m.cy - m.r - 22);
  const btn = (b: { x: number; y: number; w: number; h: number }, label: string, fill: string, txt: string) => {
    g.fillStyle = INK;
    roundRect(g, b.x, b.y + 4, b.w, b.h, 14);
    g.fill();
    roundRect(g, b.x, b.y, b.w, b.h, 14);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = txt;
    g.font = `700 16px ${theme.font.display}`;
    g.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  };
  btn(m.reset, 'Center', '#fff', INK);
  btn(m.done, 'Done', C.coral, '#fff');
}

export function drawBanner(g: CanvasRenderingContext2D, W: number, Y: number, text: string, age: number, tone: 'good' | 'bad' | 'info', life: number) {
  const pop = Math.min(1, age / 0.18);
  const ease = 1 - Math.pow(1 - pop, 3);
  const fade = Math.min(1, Math.max(0, (life - age) / 0.25));
  const s = 0.6 + 0.4 * ease + (age < 0.18 ? 0 : Math.max(0, 0.06 - (age - 0.18) * 0.2));
  g.save();
  g.translate(W / 2, Y);
  g.scale(s, s);
  g.globalAlpha = fade * ease;
  g.font = `700 30px ${theme.font.display}`;
  const w = g.measureText(text).width + 44;
  const h = 52;
  const fill = tone === 'good' ? C.teal : tone === 'bad' ? C.danger : C.sun;
  g.fillStyle = INK;
  roundRect(g, -w / 2, -h / 2 + 5, w, h, 18);
  g.fill();
  roundRect(g, -w / 2, -h / 2, w, h, 18);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = tone === 'info' ? INK : '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 0, 2);
  g.restore();
}

export function drawPrompt(g: CanvasRenderingContext2D, x: number, y: number, text: string, t: number) {
  g.save();
  g.font = `700 14px ${theme.font.display}`;
  const w = g.measureText(text).width + 26;
  const h = 30;
  const pulse = 1 + Math.sin(t * 5) * 0.03;
  g.translate(x, y + h / 2);
  g.scale(pulse, pulse);
  g.fillStyle = INK;
  roundRect(g, -w / 2, -h / 2 + 3, w, h, 15);
  g.fill();
  roundRect(g, -w / 2, -h / 2, w, h, 15);
  g.fillStyle = C.coral;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 0, 1);
  g.restore();
}

type V3 = [number, number, number];

/** Screen-space images of the ball's body axes (columns of the rotation matrix from the orientation quaternion). */
function axesOf(b: Pick<Ball, 'qw' | 'qx' | 'qy' | 'qz'>): [V3, V3, V3] {
  const { qw: w, qx: x, qy: y, qz: z } = b;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

const N_CAP = 28;
/**
 * Path of the visible part of the spherical cap {p : p.a > d} projected onto the ball disc.
 * Hidden boundary points are pushed to the rim, which yields the correct foreshortened ellipse / lune.
 */
function capPath(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: V3, d: number): boolean {
  const hx = Math.abs(a[0]) < 0.9 ? 1 : 0;
  const hy = hx ? 0 : 1;
  // e1 = normalize(a x h), e2 = a x e1
  let e1: V3 = [a[1] * 0 - a[2] * hy, a[2] * hx - a[0] * 0, a[0] * hy - a[1] * hx];
  const l = Math.hypot(e1[0], e1[1], e1[2]) || 1;
  e1 = [e1[0] / l, e1[1] / l, e1[2] / l];
  const e2: V3 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]];
  const rho = Math.sqrt(Math.max(0, 1 - d * d));
  const pts: V3[] = [];
  let front = 0;
  for (let k = 0; k < N_CAP; k++) {
    const t = (k / N_CAP) * Math.PI * 2;
    const c = Math.cos(t) * rho;
    const s = Math.sin(t) * rho;
    const p: V3 = [d * a[0] + c * e1[0] + s * e2[0], d * a[1] + c * e1[1] + s * e2[1], d * a[2] + c * e1[2] + s * e2[2]];
    if (p[2] > 0) front++;
    pts.push(p);
  }
  g.beginPath();
  if (front === 0) {
    if (a[2] > d) {
      g.arc(x, y, r, 0, Math.PI * 2);
      return true;
    }
    return false;
  }
  pts.forEach((p, i) => {
    let px2 = p[0];
    let py2 = p[1];
    if (p[2] < 0) {
      const m = Math.hypot(px2, py2) || 1;
      px2 /= m;
      py2 /= m;
    }
    if (i === 0) g.moveTo(x + px2 * r, y + py2 * r);
    else g.lineTo(x + px2 * r, y + py2 * r);
  });
  g.closePath();
  return true;
}

const OCTA: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const BADGE_COS = 0.86;
/** A stripe covers latitudes within +-33 degrees of the equator, about 54% of the sphere. */
export const BAND_SIN = Math.sin((33 * Math.PI) / 180);

/** Is the sphere point with screen-space normal (nx,ny,nz) inside the coloured band, given the image Y of the band axis? */
export function isBand(nx: number, ny: number, nz: number, Y: V3): boolean {
  return Math.abs(nx * Y[0] + ny * Y[1] + nz * Y[2]) < BAND_SIN;
}

/** Fraction of the visible disc that is band for an orientation (grid-sampled). */
export function bandCoverage(q: Pick<Ball, 'qw' | 'qx' | 'qy' | 'qz'>, n = 40): number {
  const Y = axesOf(q)[1];
  let inside = 0;
  let band = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const nx = ((i + 0.5) / n) * 2 - 1;
      const ny = ((j + 0.5) / n) * 2 - 1;
      const r2 = nx * nx + ny * ny;
      if (r2 >= 1) continue;
      inside++;
      if (isBand(nx, ny, Math.sqrt(1 - r2), Y)) band++;
    }
  }
  return band / inside;
}

const stripeCache = new Map<number, { cv: HTMLCanvasElement; key: string }>();
function hexRgb(c: string): V3 {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
function stripeCanvas(id: number, Y: V3, r: number, sc: number, q: Pick<Ball, 'qw' | 'qx' | 'qy' | 'qz'>): HTMLCanvasElement {
  const S = Math.ceil(2 * r * sc) + 2;
  let e = stripeCache.get(id);
  if (!e) {
    e = { cv: document.createElement('canvas'), key: '' };
    stripeCache.set(id, e);
  }
  const key = `${S}|${q.qw.toFixed(3)}|${q.qx.toFixed(3)}|${q.qy.toFixed(3)}|${q.qz.toFixed(3)}`;
  if (e.key === key) return e.cv;
  e.key = key;
  const cv = e.cv;
  cv.width = S;
  cv.height = S;
  const c2 = cv.getContext('2d')!;
  const img = c2.createImageData(S, S);
  const d = img.data;
  const rp = (S - 2) / 2;
  const mid = S / 2;
  const col = hexRgb(ballColor(id));
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const nx = (i + 0.5 - mid) / rp;
      const ny = (j + 0.5 - mid) / rp;
      const r2 = nx * nx + ny * ny;
      if (r2 > 1.1) continue;
      const nz = Math.sqrt(Math.max(0, 1 - r2));
      const dd = Math.abs(nx * Y[0] + ny * Y[1] + nz * Y[2]);
      const m = Math.min(1, Math.max(0, (BAND_SIN - dd) / 0.07 + 0.5));
      const o = (j * S + i) * 4;
      d[o] = 255 + (col[0] - 255) * m;
      d[o + 1] = 255 + (col[1] - 255) * m;
      d[o + 2] = 255 + (col[2] - 255) * m;
      d[o + 3] = 255;
    }
  }
  c2.putImageData(img, 0, 0);
  return cv;
}

/**
 * A rolling ball: markings are fixed points on the sphere, rotated by the integrated 3D orientation, and drawn as
 * foreshortened shapes clipped to the ball under a fixed specular gloss (same look as the mini-golf ball).
 */
export function drawBall3D(
  g: CanvasRenderingContext2D, x: number, y: number, r: number, id: number,
  q: Pick<Ball, 'qw' | 'qx' | 'qy' | 'qz'>, alpha = 1,
) {
  const [X, Y, Z] = axesOf(q);
  const col = ballColor(id);
  g.save();
  g.globalAlpha = alpha;
  // ground shadow
  g.fillStyle = 'rgba(31,37,68,0.28)';
  g.beginPath();
  g.ellipse(x + r * 0.1, y + r * 0.35, r * 0.95, r * 0.75, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = id === 0 || isStripe(id) ? '#fff' : col;
  g.fill();
  g.save();
  g.beginPath();
  g.arc(x, y, r - 0.5, 0, Math.PI * 2);
  g.clip();
  if (isStripe(id)) {
    // per-pixel band: correct from every viewpoint (a ring of colour always shows, even with a cap facing us)
    const sc = g.getTransform().a || 1;
    const cv = stripeCanvas(id, Y, r, sc, q);
    const side = cv.width / sc;
    g.drawImage(cv, x - side / 2, y - side / 2, side, side);
  }
  if (id === 0) {
    for (const o of OCTA) {
      const px2 = X[0] * o[0] + Y[0] * o[1] + Z[0] * o[2];
      const py2 = X[1] * o[0] + Y[1] * o[1] + Z[1] * o[2];
      const pz = X[2] * o[0] + Y[2] * o[1] + Z[2] * o[2];
      if (pz <= 0.05) continue;
      const dr = r * 0.2;
      g.beginPath();
      g.ellipse(x + px2 * r * 0.92, y + py2 * r * 0.92, dr * pz + 0.4, dr, Math.atan2(py2, px2), 0, Math.PI * 2);
      g.fillStyle = `rgba(232,72,85,${0.35 + 0.6 * pz})`;
      g.fill();
    }
  } else {
    // number badges on +-Z of the body, with the digit foreshortened by the local tangent basis
    for (const sgn of [1, -1]) {
      const c: V3 = [Z[0] * sgn, Z[1] * sgn, Z[2] * sgn];
      g.fillStyle = '#fff';
      if (!capPath(g, x, y, r, c, BADGE_COS)) continue;
      g.fill();
      if (c[2] < 0.12) continue;
      g.save();
      g.globalAlpha = alpha * Math.min(1, (c[2] - 0.12) * 3);
      g.transform(X[0] * sgn, X[1] * sgn, Y[0], Y[1], x + c[0] * r, y + c[1] * r);
      g.fillStyle = INK;
      g.font = `800 ${Math.max(7, r * 0.68)}px ${theme.font.display}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(id), 0, r * 0.04);
      g.restore();
    }
  }
  // soft shading and the fixed specular gloss (lighting does not roll)
  const sh = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
  sh.addColorStop(0, 'rgba(31,37,68,0)');
  sh.addColorStop(1, 'rgba(31,37,68,0.3)');
  g.fillStyle = sh;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.beginPath();
  g.arc(x - r * 0.32, y - r * 0.34, r * 0.24, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();
}
