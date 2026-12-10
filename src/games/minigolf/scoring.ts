export const MAX_STROKES = 6;

export function scoreLabel(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  if (d <= -3) return 'Albatross!';
  if (d === -2) return 'Eagle!';
  if (d === -1) return 'Birdie!';
  if (d === 0) return 'Par';
  if (d === 1) return 'Bogey';
  if (d === 2) return 'Double bogey';
  return `+${d}`;
}

export const strokesText = (n: number) => `${n} stroke${n === 1 ? '' : 's'}`;

export function parText(total: number, par: number): string {
  const d = total - par;
  if (d === 0) return 'even par';
  return `${Math.abs(d)} ${d < 0 ? 'under' : 'over'} par`;
}
