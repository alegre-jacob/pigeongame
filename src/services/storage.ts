/** localStorage persistence. Every access is wrapped: private mode / blocked storage must never crash the app. */
import type { GameDetail } from '../core/types';
import { addDays } from './dates';

export interface Histogram {
  min: number;
  max: number;
  counts: number[];
}

export interface Ranking {
  /** 0–100, share of players beaten (blended with the prior while data is thin). */
  percentile: number;
  /** Number of OTHER players who submitted today. */
  n: number;
  histogram: Histogram;
  source: 'live' | 'prior';
}

export interface GameRecord {
  id: string;
  raw: number;
  detail?: GameDetail;
  /** Filled once submitScore resolves. */
  ranking?: Ranking;
}

export interface RunState {
  /** UTC day this run belongs to. */
  day: string;
  /** Puzzle key used for lineup + seeds: the day itself, or `${day}#r${n}` for dev replays. */
  key: string;
  /** 0 for the real daily run; n ≥ 1 for dev "infinite play" replays (never submitted, no streak). */
  replay: number;
  /** Game ids for the day, frozen at first load so a mid-day deploy can't reshuffle a run. */
  lineup: string[];
  /** Index of the current (next unplayed) game; 3 when the day is complete. */
  index: number;
  /** Index of a game that was started but not finished (restarted fresh on resume). */
  started: number | null;
  results: (GameRecord | null)[];
}

export interface Streak {
  current: number;
  max: number;
  lastDay: string | null;
}

export type History = Record<string, number>;

export const KEYS = {
  run: 'dp:run',
  streak: 'dp:streak',
  history: 'dp:history',
  queue: 'dp:queue',
} as const;

export const HISTORY_DAYS = 60;

function store(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readJSON<T>(key: string): T | null {
  try {
    const raw = store()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    store()?.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode: ignore */
  }
}

// ---------- Today's run ----------

export function freshRun(day: string, lineup: string[], replay = 0): RunState {
  return { day, key: replayKey(day, replay), replay, lineup: lineup.slice(), index: 0, started: null, results: lineup.map(() => null) };
}

/** Puzzle key for a run: the plain day for the real daily, `${day}#r${n}` for replay n. */
export function replayKey(day: string, replay: number): string {
  return replay > 0 ? `${day}#r${replay}` : day;
}

export const isReplay = (run: RunState) => run.replay > 0;

/** First game without a recorded raw score (=== lineup.length when the day is complete). */
export function nextIndex(run: RunState): number {
  const i = run.results.findIndex((r) => r == null);
  return i === -1 ? run.results.length : i;
}

export const isComplete = (run: RunState) => nextIndex(run) >= run.lineup.length;
export const isRanked = (run: RunState) => run.results.every((r) => r?.ranking != null);
export const hasProgress = (run: RunState) => run.results.some((r) => r != null) || run.started != null;

function validRun(x: unknown, day: string, isKnownGame: (id: string) => boolean): x is RunState {
  if (!x || typeof x !== 'object') return false;
  const r = x as RunState;
  return (
    r.day === day &&
    Array.isArray(r.lineup) &&
    r.lineup.length > 0 &&
    r.lineup.every((id) => typeof id === 'string' && isKnownGame(id)) &&
    Array.isArray(r.results) &&
    r.results.length === r.lineup.length &&
    r.results.every((g, i) => g == null || (typeof g.raw === 'number' && g.id === r.lineup[i]))
  );
}

/**
 * Load the run for `day`. A stale/corrupt run is replaced by a fresh one using `defaultLineup`.
 * The stored `index` is recomputed from results, so reloading resumes at the next unplayed game;
 * a started-but-unfinished game is simply played again from scratch (same seed → same board).
 */
export function loadRun(day: string, defaultLineup: string[], isKnownGame: (id: string) => boolean = () => true): RunState {
  // Note: a stored replay run for today is resumed as-is (its lineup was derived from its own key).
  const stored = readJSON<unknown>(KEYS.run);
  if (validRun(stored, day, isKnownGame)) {
    const replay = typeof stored.replay === 'number' && stored.replay > 0 ? Math.floor(stored.replay) : 0;
    const run: RunState = {
      ...stored,
      replay,
      key: replayKey(day, replay),
      started: typeof stored.started === 'number' ? stored.started : null,
    };
    run.index = nextIndex(run);
    return run;
  }
  const run = freshRun(day, defaultLineup);
  saveRun(run);
  return run;
}

export function saveRun(run: RunState): void {
  writeJSON(KEYS.run, run);
}

export function markStarted(run: RunState, i: number): RunState {
  return { ...run, started: i };
}

export function recordRaw(run: RunState, i: number, raw: number, detail?: GameDetail): RunState {
  if (run.results[i]) return run; // first finish wins
  const results = run.results.slice();
  results[i] = { id: run.lineup[i], raw, detail };
  const next = { ...run, results, started: null };
  next.index = nextIndex(next);
  return next;
}

export function recordRanking(run: RunState, i: number, ranking: Ranking): RunState {
  const rec = run.results[i];
  if (!rec) return run;
  const results = run.results.slice();
  results[i] = { ...rec, ranking };
  return { ...run, results };
}

// ---------- Streak ----------

export function loadStreak(): Streak {
  const s = readJSON<Streak>(KEYS.streak);
  if (!s || typeof s.current !== 'number') return { current: 0, max: 0, lastDay: null };
  return { current: s.current, max: s.max ?? s.current, lastDay: s.lastDay ?? null };
}

/** Streak as it should be displayed on `today`: broken if the last completion was before yesterday. */
export function liveStreak(s: Streak, today: string): number {
  if (!s.lastDay) return 0;
  return s.lastDay === today || s.lastDay === addDays(today, -1) ? s.current : 0;
}

export function bumpStreak(s: Streak, day: string): Streak {
  if (s.lastDay === day) return s;
  const current = s.lastDay === addDays(day, -1) ? s.current + 1 : 1;
  return { current, max: Math.max(s.max, current), lastDay: day };
}

// ---------- History ----------

export function loadHistory(): History {
  const h = readJSON<History>(KEYS.history);
  return h && typeof h === 'object' ? h : {};
}

export function addHistory(h: History, day: string, overall: number): History {
  const next = { ...h, [day]: Math.round(overall * 10) / 10 };
  const days = Object.keys(next).sort().reverse();
  for (const d of days.slice(HISTORY_DAYS)) delete next[d];
  return next;
}

/** Record a completed day: bump streak + history (idempotent per day). */
export function recordDayComplete(day: string, overall: number): { streak: Streak; history: History } {
  const streak = bumpStreak(loadStreak(), day);
  const history = addHistory(loadHistory(), day, overall);
  writeJSON(KEYS.streak, streak);
  writeJSON(KEYS.history, history);
  return { streak, history };
}
