import { theme, roundRect } from '../../core/theme';

const C = theme.color;

export type BtnId = 'shuffle' | 'clear' | 'enter';
export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout {
  w: number;
  h: number;
  tile: number;
  gap: number;
  x0: number;
  chips: Rect;
  flashY: number;
  slotsY: number;
  tilesY: number;
  btns: (Rect & { id: BtnId })[];
}

export function computeLayout(w: number, h: number): Layout {
  const cw = Math.min(w - 24, 440);
  const gap = Math.max(6, Math.min(10, cw * 0.022));
  const tile = Math.min((cw - gap * 5) / 6, 66);
  const rowW = tile * 6 + gap * 5;
  const x0 = (w - rowW) / 2;
  const btnH = Math.max(46, Math.min(56, h * 0.075));
  const flashH = 30;
  const groupH = tile + 26 + tile + 20 + btnH;
  const avail = h - groupH - flashH;
  const chipsH = Math.max(56, Math.min(150, avail - 24));
  const blockH = chipsH + flashH + groupH;
  const spare = h - blockH;
  const top = Math.max(8, Math.min(spare - 14, spare / 2 + 20));
  const chips = { x: x0, y: top, w: rowW, h: chipsH };
  const flashY = top + chipsH + flashH / 2;
  const slotsY = top + chipsH + flashH;
  const tilesY = slotsY + tile + 26;
  const by = tilesY + tile + 20;
  const bg = 10;
  const bw = rowW - bg * 2;
  const w1 = bw * 0.28, w2 = bw * 0.28, w3 = bw - w1 - w2;
  const btns: Layout['btns'] = [
    { id: 'shuffle', x: x0, y: by, w: w1, h: btnH },
    { id: 'clear', x: x0 + w1 + bg, y: by, w: w2, h: btnH },
    { id: 'enter', x: x0 + w1 + w2 + bg * 2, y: by, w: w3 + 0, h: btnH },
  ];
  return { w, h, tile, gap, x0, chips, flashY, slotsY, tilesY, btns };
}

export const slotRect = (L: Layout, i: number): Rect => ({ x: L.x0 + i * (L.tile + L.gap), y: L.slotsY, w: L.tile, h: L.tile });
export const tileRect = (L: Layout, i: number): Rect => ({ x: L.x0 + i * (L.tile + L.gap), y: L.tilesY, w: L.tile, h: L.tile });
const inside = (r: Rect, x: number, y: number, pad = 0) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

export type Hit = { kind: 'tile' | 'slot'; i: number } | { kind: 'btn'; id: BtnId } | null;
export function hitTest(L: Layout, x: number, y: number): Hit {
  for (const b of L.btns) if (inside(b, x, y)) return { kind: 'btn', id: b.id };
  const pad = L.gap / 2;
  for (let i = 0; i < 6; i++) if (inside(tileRect(L, i), x, y, pad)) return { kind: 'tile', i };
  for (let i = 0; i < 6; i++) if (inside(slotRect(L, i), x, y, pad)) return { kind: 'slot', i };
  return null;
}

export interface Pop { text: string; x: number; y: number; age: number }
export type Kind = 'new' | 'dup' | 'bad' | 'none';

export interface Scene {
  L: Layout;
  tiles: string[];
  /** tile index per slot */
  slots: number[];
  /** preview state of the current word */
  state: Kind;
  /** seconds since each slot was filled (pop animation) */
  slotAge: number[];
  flash: string;
  flashKind: Kind;
  flashAge: number;
  shake: number;
  pops: Pop[];
  found: string[];
  pressed: BtnId | null;
  ended: boolean;
  endAge: number;
  missed: string[];
  loading: string | null;
  hint: boolean;
}

const FILL: Record<Kind, string> = { new: C.teal, dup: C.sun, bad: C.danger, none: C.surface };

function sticker(ctx: CanvasRenderingContext2D, r: Rect, rad: number, fill: string, pressed = false) {
  const sy = theme.shadowY;
  const dy = pressed ? sy - 1 : 0;
  roundRect(ctx, r.x, r.y + sy, r.w, r.h, rad);
  ctx.fillStyle = C.ink;
  ctx.fill();
  roundRect(ctx, r.x, r.y + dy, r.w, r.h, rad);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = theme.outline;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
}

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
  const shakeX = s.shake > 0 ? Math.sin(s.shake * 60) * 2.5 * Math.min(1, s.shake / 0.15) : 0;
  const used = new Set(s.slots);
  const r = L.tile * 0.22;
  const fontPx = L.tile * 0.52;

  // found words
  drawChips(ctx, s);

  // flash message
  if (s.flash) {
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, s.flashAge - 0.5) / 0.5);
    ctx.font = `700 20px ${theme.font.display}`;
    ctx.fillStyle = s.flashKind === 'new' ? C.teal : s.flashKind === 'dup' ? '#C98A00' : C.danger;
    ctx.fillText(s.flash, L.w / 2, L.flashY);
    ctx.globalAlpha = 1;
  }

  // slots
  ctx.save();
  ctx.translate(shakeX, 0);
  const tint: Kind = s.flashAge < 0.35 && s.flashKind !== 'none' && s.flash ? s.flashKind : s.state;
  for (let i = 0; i < 6; i++) {
    const rc = slotRect(L, i);
    if (i < s.slots.length) {
      const age = s.slotAge[i] ?? 1;
      const sc = age < 0.14 ? 0.85 + (age / 0.14) * 0.15 + Math.sin((age / 0.14) * Math.PI) * 0.08 : 1;
      ctx.save();
      ctx.translate(rc.x + rc.w / 2, rc.y + rc.h / 2);
      ctx.scale(sc, sc);
      const rr = { x: -rc.w / 2, y: -rc.h / 2, w: rc.w, h: rc.h };
      sticker(ctx, rr, r, FILL[tint]);
      ctx.font = `700 ${fontPx}px ${theme.font.display}`;
      ctx.fillStyle = tint === 'new' || tint === 'bad' ? '#fff' : C.ink;
      ctx.fillText(s.tiles[s.slots[i]].toUpperCase(), 0, 2);
      ctx.restore();
    } else {
      roundRect(ctx, rc.x, rc.y + 2, rc.w, rc.h - 2, r);
      ctx.fillStyle = '#F6EBD3';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.line;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.restore();

  // tile row
  for (let i = 0; i < 6; i++) {
    const rc = tileRect(L, i);
    if (used.has(i)) {
      roundRect(ctx, rc.x, rc.y + sy, rc.w, rc.h - sy, r);
      ctx.fillStyle = '#F0E4CB';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.line;
      ctx.stroke();
    } else {
      sticker(ctx, rc, r, C.surface);
      ctx.font = `700 ${fontPx}px ${theme.font.display}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(s.tiles[i].toUpperCase(), rc.x + rc.w / 2, rc.y + rc.h / 2 + 2);
    }
  }

  // buttons
  const labels: Record<BtnId, string> = { shuffle: 'Shuffle', clear: 'Clear', enter: 'Enter' };
  for (const b of L.btns) {
    const pr = s.pressed === b.id;
    const main = b.id === 'enter';
    sticker(ctx, b, b.h * 0.34, main ? C.coral : C.surface, pr);
    ctx.font = `700 ${Math.min(20, b.h * 0.4)}px ${theme.font.display}`;
    ctx.fillStyle = main ? '#fff' : C.ink;
    ctx.fillText(labels[b.id], b.x + b.w / 2, b.y + b.h / 2 + (pr ? sy - 1 : 0) + 1);
  }

  // pops
  for (const pop of s.pops) {
    const a = pop.age / 0.9;
    ctx.globalAlpha = Math.max(0, 1 - a * a);
    ctx.font = `700 ${L.tile * 0.56}px ${theme.font.display}`;
    const py = pop.y - a * 50;
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.ink;
    ctx.lineJoin = 'round';
    ctx.strokeText(pop.text, pop.x, py);
    ctx.fillStyle = C.sun;
    ctx.fillText(pop.text, pop.x, py);
    ctx.globalAlpha = 1;
  }

  if (s.ended) drawEnd(ctx, s);
}

function drawChips(ctx: CanvasRenderingContext2D, s: Scene) {
  const { chips } = s.L;
  ctx.textAlign = 'left';
  ctx.font = `700 14px ${theme.font.body}`;
  ctx.fillStyle = C.inkSoft;
  const n = s.found.length;
  ctx.fillText(n ? `${n} word${n === 1 ? '' : 's'} found` : 'Make words from the letters', chips.x, chips.y + 10);
  if (!n && s.hint) {
    ctx.fillText('Type to play · Enter to submit · Space to shuffle', chips.x, chips.y + 32);
  }
  const ch = 26, pad = 10, gx = 6, gy = 6;
  let x = chips.x, y = chips.y + 28;
  ctx.font = `700 14px ${theme.font.display}`;
  const list = s.found.slice().reverse();
  let shown = 0;
  for (const w of list) {
    const text = w.toUpperCase();
    const cw = ctx.measureText(text).width + pad * 2;
    if (x + cw > chips.x + chips.w) {
      x = chips.x;
      y += ch + gy;
    }
    if (y + ch > chips.y + chips.h) break;
    roundRect(ctx, x, y, cw, ch, ch / 2);
    ctx.fillStyle = w.length >= 6 ? C.sun : C.sand;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    ctx.fillStyle = C.ink;
    ctx.fillText(text, x + pad, y + ch / 2 + 1);
    x += cw + gx;
    shown++;
  }
  if (shown < list.length) {
    ctx.fillStyle = C.inkSoft;
    ctx.textAlign = 'right';
    ctx.fillText(`+${list.length - shown} more`, chips.x + chips.w, chips.y + 10);
  }
  ctx.textAlign = 'center';
}

function drawEnd(ctx: CanvasRenderingContext2D, s: Scene) {
  const { L } = s;
  const sy = theme.shadowY;
  const a = Math.min(1, s.endAge / 0.3);
  const top = L.chips.y - 6;
  const bottom = L.btns[0].y + L.btns[0].h + sy + 6;
  ctx.globalAlpha = a * 0.7;
  roundRect(ctx, L.x0 - 8, top, L.tile * 6 + L.gap * 5 + 16, bottom - top, 22);
  ctx.fillStyle = C.bg;
  ctx.fill();
  ctx.globalAlpha = a;
  const miss = s.missed.length > 0;
  const lw = Math.min(L.tile * 6 + L.gap * 5, 280), lh = miss ? 120 : 74;
  const lx = L.w / 2 - lw / 2;
  const ly = (top + bottom) / 2 - lh / 2 + (1 - a) * 12;
  roundRect(ctx, lx, ly + sy + 2, lw, lh, 24);
  ctx.fillStyle = C.ink;
  ctx.fill();
  roundRect(ctx, lx, ly, lw, lh, 24);
  ctx.fillStyle = C.coral;
  ctx.fill();
  ctx.lineWidth = theme.outline;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `700 40px ${theme.font.display}`;
  ctx.fillText('Time!', L.w / 2, ly + 38);
  if (miss) {
    ctx.font = `600 15px ${theme.font.body}`;
    ctx.fillText('You missed', L.w / 2, ly + 74);
    ctx.font = `700 24px ${theme.font.display}`;
    ctx.fillText(s.missed.slice(0, 2).map((w) => w.toUpperCase()).join(' · '), L.w / 2, ly + 98);
  }
  ctx.globalAlpha = 1;
}
