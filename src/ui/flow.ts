/** Pure screen-flow rules for the App state machine (unit tested). */
import type { GameDetail } from '../core/types';
import { dailyLineup } from '../core/rotation';
import { gameSeed } from '../core/seed';
import { gameById } from '../games/registry';
import { freshRun, loadRun, replayKey, type RunState } from '../services/storage';

export type Screen =
  | { name: 'home' }
  | { name: 'intro'; index: number }
  | { name: 'play'; index: number; nonce: number }
  | { name: 'result'; index: number }
  | { name: 'summary' }
  // Endless mode: separate from the daily run.
  | { name: 'endless' }
  | { name: 'endless-intro'; id: string }
  | { name: 'endless-play'; id: string; seed: number; nonce: number }
  | { name: 'endless-result'; id: string; score: number; detail?: GameDetail; newBest: boolean; best: number | null };

/** Where to go once game `index` has finished (after its end animation). */
export function afterFinish(index: number, total: number, showResults: boolean): Screen {
  if (showResults) return { name: 'result', index };
  return index + 1 < total ? { name: 'intro', index: index + 1 } : { name: 'summary' };
}

/** Where "Next" on a result screen leads. */
export function afterResult(index: number, total: number): Screen {
  return index + 1 < total ? { name: 'intro', index: index + 1 } : { name: 'summary' };
}

/** Lineup ids for a puzzle key (the day, or a replay key). */
export const lineupFor = (key: string) => dailyLineup(key).map((g) => g.id);

/** Seed for a game in a run: replays get their own seeds, so new boards every time. */
export const seedFor = (run: Pick<RunState, 'key'>, gameId: string) => gameSeed(run.key, gameId);

const known = (id: string) => gameById(id) != null;

/** Today's run from storage (resuming), or a fresh real daily run. */
export function initRun(day: string): RunState {
  return loadRun(day, lineupFor(day), known);
}

/** A fresh run: replay 0 is the real daily, n ≥ 1 a dev replay with its own lineup + seeds. */
export function newRun(day: string, replay: number): RunState {
  return freshRun(day, lineupFor(replayKey(day, replay)), replay);
}

/** "#10" or "#10 · replay 2". */
export function puzzleLabel(dayNum: number, replay: number): string {
  return replay > 0 ? `#${dayNum} · replay ${replay}` : `#${dayNum}`;
}
