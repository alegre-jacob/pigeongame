import { theme, roundRect } from '../../core/theme';

const C = theme.color;

export interface Layout {
  w: number;
  h: number;
  gx: number; // grid left
  gy: number; // grid top
  size: number;
  tile: number;
  gap: number;
  bubble: { x: number; y: number; w: number; h: number };
}

export function computeLayout(w: number, h: number): Layout {
  const bubbleH = Math.max(40, Math.min(56, h * 0.09));
  const top = 10;
  const availH = h - top - bubbleH - 16 - 30;
  const size = Math.max(120, Math.min(420, w - 24, availH));
  const gap = size * 0.04;
  const tile = (size - gap * 3) / 4;
  const gx = (w - size) / 2;
  const gy = top + bubbleH + 16 + Math.max(0, (availH - size) / 2);
  const bw = Math.min(w - 24, size);
  return { w, h, gx, gy, size, tile, gap, bubble: { x: (w - bw) / 2, y: top, w: bw, h: bubbleH } };
}

export function tileCenter(L: Layout, i: number) {
  const r = Math.floor(i / 4), c = i % 4;
  return { x: L.gx + c * (L.tile + L.gap) + L.tile / 2, y: L.gy + r * (L.tile + L.gap) + L.tile / 2 };
}

/** Tile index under (x,y) within 40% of tile size from centre, or -1. */
export function hitTile(L: Layout, x: number, y: number, radiusFrac = 0.4): number {
  let best = -1, bd = Infinity;
  const rad = L.tile * radiusFrac;
  for (let i = 0; i < 16; i++) {
    const p = tileCenter(L, i);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < rad && d < bd) { bd = d; best = i; }
  }
  return best;
}

export type SelState = 'new' | 'dup' | 'none';

export interface Pop { text: string; x: number; y: number; age: number }

export interface Scene {
  L: Layout;
  letters: string[];
  path: number[];
  word: string;
  state: SelState;
  flash: string; // transient message when idle
  flashAge: number;
  shake: number; // seconds remaining
  pops: Pop[];
  ended: boolean;
  endAge: number;
  loading: string | null;
  hint: boolean;
  badFlash: number;
}

const FILL: Record<SelState, string> = { new: C.teal, dup: C.sun, none: '#F6EBD3' };
const LINE: Record<SelState, string> = { new: '#0E8A7E', dup: '#E0A010', none: C.inkSoft };

export function draw(ctx: CanvasRenderingContext2D, s: Scene) {
  const { L } = s;
  ctx.clearRect(0, 0, L.w, L.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (s.loading) {
    ctx.fillStyle = C.inkSoft;
    ctx.font = `600 22px ${theme.font.display}`;
    ctx.fillText(s.loading, L.w / 2, L.h / 2);
    return;
  }

  const sy = theme.shadowY;
  const sel = new Set(s.path);
  const shakeX = s.shake > 0 ? Math.sin(s.shake * 70) * 6 * Math.min(1, s.shake / 0.2) : 0;

  // word bubble
  const b = L.bubble;
  const active = s.path.length > 0;
  const bFill = s.badFlash > 0 ? C.danger : active ? FILL[s.state] : C.surface;
  ctx.save();
  ctx.translate(shakeX, 0);
  roundRect(ctx, b.x, b.y + sy, b.w, b.h, b.h / 2);
  ctx.fillStyle = C.ink;
  ctx.fill();
  roundRect(ctx, b.x, b.y, b.w, b.h, b.h / 2);
  ctx.fillStyle = bFill;
  ctx.fill();
  ctx.lineWidth = theme.outline;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
  const text = active ? s.word.toUpperCase() : s.flash;
  if (text) {
    let fs = Math.min(b.h * 0.6, 34);
    const t = text;
    ctx.font = `700 ${fs}px ${theme.font.display}`;
    const mw = ctx.measureText(t).width;
    if (mw > b.w - 30) {
      fs = Math.max(12, fs * ((b.w - 30) / mw));
      ctx.font = `700 ${fs}px ${theme.font.display}`;
    }
    ctx.fillStyle = active && s.state === 'new' ? '#fff' : active ? C.ink : s.flash.startsWith('+') ? C.teal : C.inkSoft;
    ctx.globalAlpha = active ? 1 : Math.max(0, Math.min(1, 1.6 - s.flashAge));
    ctx.fillText(t, b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // tiles
  const r = L.tile * 0.22;
  const fontPx = L.tile * 0.5;
  for (let i = 0; i < 16; i++) {
    const p = tileCenter(L, i);
    const x = p.x - L.tile / 2 + (sel.has(i) ? 0 : 0) + (s.shake > 0 ? shakeX : 0);
    const pressed = sel.has(i);
    const dy = pressed ? sy - 1 : 0;
    const y = p.y - L.tile / 2 + dy;
    roundRect(ctx, x, p.y - L.tile / 2 + sy, L.tile, L.tile, r);
    ctx.fillStyle = C.ink;
    ctx.fill();
    roundRect(ctx, x, y, L.tile, L.tile, r);
    ctx.fillStyle = pressed ? FILL[s.state] : C.surface;
    ctx.fill();
    ctx.lineWidth = theme.outline;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
  }

  // connecting line
  if (s.path.length > 1) {
    ctx.save();
    ctx.translate(s.shake > 0 ? shakeX : 0, sy - 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = L.tile * 0.26;
    ctx.strokeStyle = LINE[s.state];
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    s.path.forEach((idx, k) => {
      const p = tileCenter(L, idx);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // letters
  ctx.font = `700 ${fontPx}px ${theme.font.display}`;
  for (let i = 0; i < 16; i++) {
    const p = tileCenter(L, i);
    const pressed = sel.has(i);
    const dy = pressed ? sy - 1 : 0;
    ctx.fillStyle = pressed && s.state === 'new' ? '#fff' : C.ink;
    ctx.fillText(s.letters[i].toUpperCase(), p.x + (s.shake > 0 ? shakeX : 0), p.y + dy + 2);
  }

  if (s.hint && !s.ended) {
    ctx.font = `600 14px ${theme.font.body}`;
    ctx.fillStyle = C.inkSoft;
    ctx.fillText('Type to play · Enter to submit', L.w / 2, L.gy + L.size + 22);
  }

  // pops
  for (const pop of s.pops) {
    const a = pop.age / 0.9;
    ctx.globalAlpha = Math.max(0, 1 - a * a);
    ctx.font = `700 ${L.tile * 0.42}px ${theme.font.display}`;
    const py = pop.y - 10 - a * 50;
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.ink;
    ctx.lineJoin = 'round';
    ctx.strokeText(pop.text, pop.x, py);
    ctx.fillStyle = C.sun;
    ctx.fillText(pop.text, pop.x, py);
    ctx.globalAlpha = 1;
  }

  // end state
  if (s.ended) {
    const a = Math.min(1, s.endAge / 0.3);
    ctx.globalAlpha = a * 0.65;
    roundRect(ctx, L.gx - 6, L.gy - 6, L.size + 12, L.size + 12, 22);
    ctx.fillStyle = C.bg;
    ctx.fill();
    ctx.globalAlpha = a;
    const lw = Math.min(L.size * 0.7, 260), lh = 74;
    const lx = L.w / 2 - lw / 2, ly = L.gy + L.size / 2 - lh / 2 + (1 - a) * 12;
    roundRect(ctx, lx, ly + sy + 2, lw, lh, 24);
    ctx.fillStyle = C.ink;
    ctx.fill();
    roundRect(ctx, lx, ly, lw, lh, 24);
    ctx.fillStyle = C.coral;
    ctx.fill();
    ctx.lineWidth = theme.outline;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    ctx.font = `700 40px ${theme.font.display}`;
    ctx.fillStyle = '#fff';
    ctx.fillText('Time!', L.w / 2, ly + lh / 2 + 2);
    ctx.globalAlpha = 1;
  }
}
