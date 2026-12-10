/**
 * Design tokens shared by canvas games and the React UI (mirrored as CSS vars in
 * src/index.css). Look: warm, chunky, toy-like — cream paper, inky navy outlines,
 * bright candy accents, soft drop shadows offset straight down ("sticker" feel).
 */
export const theme = {
  color: {
    bg: '#FFF6E9', // cream paper
    surface: '#FFFFFF',
    ink: '#1F2544', // outlines + text
    inkSoft: '#5B6285',
    line: '#E8DCC8',
    coral: '#FF6B5B', // primary accent / CTA
    teal: '#1FB5A6', // success / good
    sun: '#FFC23C', // highlight / gold
    sky: '#5AA9FF',
    grape: '#8B6CFF',
    grass: '#58C46B',
    grassDark: '#3E9E50',
    sand: '#F3D9A4',
    wood: '#C98B55',
    danger: '#E84855',
  },
  font: {
    display: '"Fredoka", "Nunito", system-ui, sans-serif',
    body: '"Nunito", system-ui, sans-serif',
  },
  radius: { sm: 10, md: 16, lg: 24 },
  /** Offset for the hard "sticker" shadow drawn under tiles/buttons. */
  shadowY: 4,
  outline: 3,
} as const;

/** Draw a rounded rect path (canvas helper used across games). */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
