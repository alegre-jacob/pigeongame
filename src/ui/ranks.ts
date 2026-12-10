/** Fun bird-themed rank titles by overall Pigeon Score band, plus shared colour helpers. */

export interface RankTitle {
  min: number;
  title: string;
  emoji: string;
  blurb: string;
}

export const RANK_TITLES: RankTitle[] = [
  { min: 95, title: 'Golden Pigeon', emoji: '👑', blurb: 'Legend of the plaza. Statues are made of you.' },
  { min: 85, title: 'Sky Captain', emoji: '🛩️', blurb: 'Cruising high above the flock.' },
  { min: 75, title: 'Homing Hero', emoji: '🧭', blurb: 'Always finds the way to the top.' },
  { min: 62, title: 'Rooftop Regular', emoji: '🏙️', blurb: 'Great view from up here.' },
  { min: 50, title: 'Plaza Strutter', emoji: '😎', blurb: 'Head bobbing with confidence.' },
  { min: 35, title: 'Breadcrumb Bandit', emoji: '🥖', blurb: 'Snatching points wherever they fall.' },
  { min: 20, title: 'Puddle Paddler', emoji: '💧', blurb: 'Finding your feet. Webbed or not.' },
  { min: 0, title: 'Fledgling', emoji: '🐣', blurb: 'Everybody starts in the nest.' },
];

export function rankTitle(score: number): RankTitle {
  return RANK_TITLES.find((r) => score >= r.min) ?? RANK_TITLES[RANK_TITLES.length - 1];
}

/** CSS colour variable for a percentile. */
export function pctColor(p: number): string {
  if (p >= 75) return 'var(--teal)';
  if (p >= 50) return 'var(--sky)';
  if (p >= 25) return 'var(--sun)';
  return 'var(--coral)';
}
