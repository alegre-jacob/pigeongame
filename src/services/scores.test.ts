import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { installMemoryStorage } from './testLocalStorage';
import { gameById } from '../games/registry';
import { PRIOR_WEIGHT, priorHistogram, priorPercentile } from '../core/rank';
import { flushQueue, loadQueue, rankFromStats, submitScore } from './scores';

const minigolf = gameById('minigolf')!;
const archery = gameById('archery')!;

beforeEach(() => {
  installMemoryStorage();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('submitScore offline (no Supabase)', () => {
  it('ranks lower-is-better minigolf: fewer strokes → higher percentile', async () => {
    expect(minigolf.higherIsBetter).toBe(false);
    const { mean, sd } = minigolf.prior;
    const good = await submitScore('2026-12-10', minigolf, mean - sd, null);
    const avg = await submitScore('2026-12-10', minigolf, mean, null);
    const bad = await submitScore('2026-12-10', minigolf, mean + 2 * sd, null);
    expect(good.percentile).toBeGreaterThan(avg.percentile);
    expect(avg.percentile).toBeGreaterThan(bad.percentile);
    expect(avg.percentile).toBeCloseTo(50, 0);
    expect(good.source).toBe('prior');
    expect(good.n).toBe(0);
    expect(good.histogram).toEqual(priorHistogram(minigolf.prior));
    expect(loadQueue()).toEqual([]); // nothing to retry in pure offline mode
  });

  it('ranks higher-is-better archery the normal way', async () => {
    const hi = await submitScore('2026-12-10', archery, 80, null);
    const lo = await submitScore('2026-12-10', archery, 30, null);
    expect(hi.percentile).toBeGreaterThan(lo.percentile);
  });
});

function fakeClient(rpc: (...a: unknown[]) => Promise<{ data: unknown; error: unknown }>): SupabaseClient {
  return {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'x' } } }),
      signInAnonymously: async () => ({ error: null }),
    },
    rpc,
  } as unknown as SupabaseClient;
}

describe('submitScore online', () => {
  it('falls back to the prior and queues on failure, then flushes', async () => {
    const failing = fakeClient(async () => ({ data: null, error: new Error('network') }));
    const r = await submitScore('2026-12-10', minigolf, 7, failing);
    expect(r.source).toBe('prior');
    expect(r.percentile).toBeCloseTo(priorPercentile(7, minigolf.prior, false));
    expect(loadQueue()).toEqual([{ day: '2026-12-10', game: 'minigolf', raw: 7, tries: 0 }]);

    const rpc = vi.fn(async () => ({ data: { n: 1, percentile: 50, min: 7, max: 9, histogram: [] }, error: null }));
    expect(await flushQueue(fakeClient(rpc), '2026-12-10')).toBe(1);
    expect(rpc).toHaveBeenCalledWith('submit_score', { p_day: '2026-12-10', p_game: 'minigolf', p_raw: 7 });
    expect(loadQueue()).toEqual([]);
  });

  it('blends live and prior with w = n/(n+PRIOR_WEIGHT) and uses prior curve when n < 30', async () => {
    const stats = { n: 10, percentile: 90, min: 4, max: 15, histogram: Array(20).fill(1), raw: 8 };
    const r = await submitScore('2026-12-10', minigolf, 8, fakeClient(async () => ({ data: stats, error: null })));
    const w = 10 / (10 + PRIOR_WEIGHT);
    expect(r.source).toBe('live');
    expect(r.n).toBe(10);
    expect(r.percentile).toBeCloseTo(w * 90 + (1 - w) * priorPercentile(8, minigolf.prior, false));
    expect(r.histogram).toEqual(priorHistogram(minigolf.prior));
  });

  it('uses the real histogram once n >= 30', () => {
    const hist = Array.from({ length: 20 }, (_, i) => i);
    const r = rankFromStats(minigolf, 8, { n: 400, percentile: 70, min: 4, max: 15, histogram: hist });
    expect(r.histogram).toEqual({ min: 4, max: 15, counts: hist });
    // With n=400 real data dominates: w = 400/450 ≈ 0.89.
    const w = 400 / (400 + PRIOR_WEIGHT);
    expect(r.percentile).toBeCloseTo(w * 70 + (1 - w) * priorPercentile(8, minigolf.prior, false));
  });

  it('drops stale queue entries', async () => {
    localStorage.setItem('dp:queue', JSON.stringify([{ day: '2026-12-01', game: 'archery', raw: 50, tries: 0 }]));
    const rpc = vi.fn();
    await flushQueue(fakeClient(rpc as never), '2026-12-10');
    expect(rpc).not.toHaveBeenCalled();
    expect(loadQueue()).toEqual([]);
  });
});
