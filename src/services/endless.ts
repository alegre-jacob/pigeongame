/** Endless mode: per-game local bests + play counts under `dp:endless`. Never touches the daily run, streak or history. */
import { readJSON, writeJSON } from './storage';

export const ENDLESS_KEY = 'dp:endless';

export interface EndlessEntry {
  best: number | null;
  plays: number;
}
export type EndlessStats = Record<string, EndlessEntry>;

export function loadEndless(): EndlessStats {
  const raw = readJSON<unknown>(ENDLESS_KEY);
  const out: EndlessStats = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, Partial<EndlessEntry>>)) {
    if (!v || typeof v !== 'object') continue;
    out[id] = {
      best: typeof v.best === 'number' && Number.isFinite(v.best) ? v.best : null,
      plays: typeof v.plays === 'number' && v.plays > 0 ? Math.floor(v.plays) : 0,
    };
  }
  return out;
}

export function isNewBest(prev: number | null | undefined, score: number, higherIsBetter: boolean): boolean {
  if (prev == null) return true;
  return higherIsBetter ? score > prev : score < prev;
}

/** Pure: stats after one finished round. `newBest` is true when this round beat the previous best (or was the first). */
export function applyEndless(
  stats: EndlessStats,
  id: string,
  score: number,
  higherIsBetter: boolean,
): { stats: EndlessStats; newBest: boolean; previousBest: number | null } {
  const cur = stats[id] ?? { best: null, plays: 0 };
  const newBest = isNewBest(cur.best, score, higherIsBetter);
  return {
    stats: { ...stats, [id]: { best: newBest ? score : cur.best, plays: cur.plays + 1 } },
    newBest,
    previousBest: cur.best,
  };
}

/** Load, apply, persist. */
export function recordEndless(id: string, score: number, higherIsBetter: boolean) {
  const res = applyEndless(loadEndless(), id, score, higherIsBetter);
  writeJSON(ENDLESS_KEY, res.stats);
  return res;
}

/** Random unsigned 32-bit seed. */
export function randomSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
}
