/** Score submission + ranking. Live percentiles are blended with the game's prior until data is plentiful. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GameMeta } from '../core/types';
import { PRIOR_WEIGHT, priorHistogram, priorPercentile } from '../core/rank';
import { ensureSession, supabase } from './supabase';
import { addDays } from './dates';
import { todayKey } from '../core/seed';
import { KEYS, readJSON, writeJSON, type Histogram, type Ranking } from './storage';

export type { Histogram, Ranking };

type RankMeta = Pick<GameMeta, 'id' | 'prior' | 'higherIsBetter'>;

/** Below this many other players we draw the prior curve instead of the (noisy) real histogram. */
export const MIN_LIVE_FOR_CURVE = 30;
const TIMEOUT_MS = 8000;
const MAX_TRIES = 5;

/** Shape returned by the submit_score / day_stats RPCs. */
export interface DayStats {
  n: number;
  percentile: number | null;
  min: number | null;
  max: number | null;
  histogram: number[];
  raw?: number;
}

export interface QueuedSubmission {
  day: string;
  game: string;
  raw: number;
  tries: number;
}

const clamp = (p: number) => Math.max(0, Math.min(100, p));

/** Rank purely against the prior (offline / failure / nobody else played yet). */
export function priorRanking(meta: RankMeta, raw: number): Ranking {
  return {
    percentile: clamp(priorPercentile(raw, meta.prior, meta.higherIsBetter)),
    n: 0,
    histogram: priorHistogram(meta.prior),
    source: 'prior',
  };
}

/** Blend the server's among-others percentile with the prior: w = n / (n + PRIOR_WEIGHT). */
export function rankFromStats(meta: RankMeta, raw: number, stats: DayStats): Ranking {
  const n = Math.max(0, Number(stats.n) || 0);
  const prior = priorPercentile(raw, meta.prior, meta.higherIsBetter);
  if (n === 0 || stats.percentile == null) return { ...priorRanking(meta, raw), source: 'live' };
  const w = n / (n + PRIOR_WEIGHT);
  const percentile = clamp(w * Number(stats.percentile) + (1 - w) * prior);
  const useReal =
    n >= MIN_LIVE_FOR_CURVE &&
    Array.isArray(stats.histogram) &&
    stats.histogram.length > 0 &&
    stats.min != null &&
    stats.max != null &&
    Number(stats.max) > Number(stats.min);
  const histogram: Histogram = useReal
    ? { min: Number(stats.min), max: Number(stats.max), counts: stats.histogram.map(Number) }
    : priorHistogram(meta.prior);
  return { percentile, n, histogram, source: 'live' };
}

function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(p).then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function rpcSubmit(client: SupabaseClient, day: string, game: string, raw: number): Promise<DayStats> {
  await ensureSession(client);
  const { data, error } = await client.rpc('submit_score', { p_day: day, p_game: game, p_raw: raw });
  if (error) throw error;
  return data as DayStats;
}

// ---------- retry queue ----------

export function loadQueue(): QueuedSubmission[] {
  const q = readJSON<QueuedSubmission[]>(KEYS.queue);
  return Array.isArray(q) ? q : [];
}

export function enqueue(day: string, game: string, raw: number): void {
  const q = loadQueue().filter((s) => !(s.day === day && s.game === game));
  q.push({ day, game, raw, tries: 0 });
  writeJSON(KEYS.queue, q);
}

/** Retry queued submissions (called on app load). Drops entries the server would reject anyway. */
export async function flushQueue(client: SupabaseClient | null = supabase, today?: string): Promise<number> {
  const q = loadQueue();
  if (!client || q.length === 0) return 0;
  const oldest = addDays(today ?? todayKey(), -1);
  const keep: QueuedSubmission[] = [];
  let sent = 0;
  for (const s of q) {
    if (s.day < oldest || s.tries >= MAX_TRIES) continue;
    try {
      await withTimeout(rpcSubmit(client, s.day, s.game, s.raw), TIMEOUT_MS);
      sent++;
    } catch {
      keep.push({ ...s, tries: s.tries + 1 });
    }
  }
  writeJSON(KEYS.queue, keep);
  return sent;
}

// ---------- main entry ----------

/**
 * Submit a raw score and get back a ranking for the result screen.
 * Offline mode (no Supabase env) → prior only. Network/RPC failure → prior + queued for retry.
 */
export async function submitScore(
  day: string,
  meta: RankMeta,
  raw: number,
  client: SupabaseClient | null = supabase,
): Promise<Ranking> {
  if (!client) return priorRanking(meta, raw);
  try {
    const stats = await withTimeout(rpcSubmit(client, day, meta.id, raw), TIMEOUT_MS);
    // The leaderboard keeps only the first submission, but the player is always ranked on the
    // score they just played (the server computes the percentile for p_raw, see migration 005).
    return rankFromStats(meta, raw, stats);
  } catch (e) {
    console.warn('[scores] submit failed, ranking against prior', e);
    enqueue(day, meta.id, raw);
    return priorRanking(meta, raw);
  }
}
