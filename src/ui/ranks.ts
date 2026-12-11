import type { GameRecord } from '../services/storage';
import type { IconName } from './components/Icon';
import { MIN_LIVE_FOR_CURVE } from '../services/scores';

/** Fun bird-themed rank titles by overall Pigeon Score band, plus shared colour helpers. */

export interface RankTitle {
  min: number;
  title: string;
  /** Small SVG badge shown next to the title. */
  icon: IconName;
  blurb: string;
}

export const RANK_TITLES: RankTitle[] = [
  { min: 95, title: 'Golden Pigeon', icon: 'crown', blurb: 'Legend of the plaza. Statues are made of you.' },
  { min: 85, title: 'Sky Captain', icon: 'wing', blurb: 'Cruising high above the flock.' },
  { min: 75, title: 'Homing Hero', icon: 'compass', blurb: 'Always finds the way to the top.' },
  { min: 62, title: 'Rooftop Regular', icon: 'roof', blurb: 'Great view from up here.' },
  { min: 50, title: 'Plaza Strutter', icon: 'star', blurb: 'Head bobbing with confidence.' },
  { min: 35, title: 'Breadcrumb Bandit', icon: 'bread', blurb: 'Snatching points wherever they fall.' },
  { min: 20, title: 'Puddle Paddler', icon: 'drop', blurb: 'Finding your feet. Webbed or not.' },
  { min: 0, title: 'Fledgling', icon: 'egg', blurb: 'Everybody starts in the nest.' },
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

/** Flight-log tier colour: teal ≥70, sun 40–69, coral <40. */
export function flightTier(p: number): 'teal' | 'sun' | 'coral' {
  if (p >= 70) return 'teal';
  if (p >= 40) return 'sun';
  return 'coral';
}

/** Whole-number "percent beaten", clamped like betterThanLabel (0–99). */
export const beatPct = (p: number) => Math.max(0, Math.min(99, Math.round(p)));

/** True while any game's ranking leans on the prior rather than plenty of real scores. */
export function isPriorBased(records: (GameRecord | null)[]): boolean {
  return records.some((r) => !r?.ranking || r.ranking.source === 'prior' || r.ranking.n < MIN_LIVE_FOR_CURVE);
}
