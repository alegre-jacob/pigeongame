import { describe, expect, it } from 'vitest';
import { priorHistogram } from '../../core/rank';
import { buildCurve, xAtPercentile } from './curve';

const BOX = { left: 0, right: 100, top: 0, base: 100 };

describe('bell curve geometry', () => {
  it('places the marker monotonically with percentile and centred at 50', () => {
    const g = buildCurve(priorHistogram({ mean: 0, sd: 1 }).counts, true, BOX);
    const xs = [1, 25, 50, 75, 99].map((p) => xAtPercentile(g, BOX.base, p));
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(xs[2]).toBeCloseTo(50, 0);
  });
  it('handles empty histograms', () => {
    const g = buildCurve([], true, BOX);
    expect(Number.isFinite(xAtPercentile(g, BOX.base, 30))).toBe(true);
  });
});

import { flightY, niceTickValues, rawAxisTicks, valueToX } from './curve';
import { gameById } from '../../games/registry';

describe('raw score axis ticks', () => {
  const box = { left: 14, right: 306 };

  it('produces 4–6 nice, in-range, non-negative ticks for every game prior', () => {
    for (const id of ['wordhunt', 'minigolf', 'archery', 'darts', 'basketball', 'anagrams']) {
      const g = gameById(id)!;
      const h = priorHistogram(g.prior);
      const vals = niceTickValues(h.min, h.max);
      expect(vals.length, id).toBeGreaterThanOrEqual(4);
      expect(vals.length, id).toBeLessThanOrEqual(6);
      for (const v of vals) {
        expect(v).toBeGreaterThanOrEqual(Math.max(0, h.min));
        expect(v).toBeLessThanOrEqual(h.max);
      }
    }
    expect(niceTickValues(1.5, 16.5)).toEqual([3, 6, 9, 12, 15]);
  });

  it('runs left→right ascending for higher-is-better games', () => {
    const prior = gameById('archery')!.prior;
    const h = priorHistogram(prior);
    const ticks = rawAxisTicks(h, true, box);
    const values = ticks.map((t) => t.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    // the prior mean sits under the curve's peak (centre)
    expect(valueToX(prior.mean, { ...h, buckets: 20 }, true, box)).toBeCloseTo(160, 0);
  });

  it('reverses for minigolf so fewer strokes sit on the right', () => {
    const mg = gameById('minigolf')!;
    expect(mg.higherIsBetter).toBe(false);
    // Fixed range so the expected labels don't depend on tuning of the prior.
    const fixed = { min: 1.5, max: 16.5, counts: Array(20).fill(1) };
    const ticks = rawAxisTicks(fixed, false, box);
    expect(ticks.map((t) => t.value)).toEqual([15, 12, 9, 6, 3]); // sorted by x: descending strokes
    expect(ticks.map((t) => t.label)).toEqual(['15', '12', '9', '6', '3']);
    expect(ticks[ticks.length - 1].x).toBeGreaterThan(ticks[0].x);
    // And with the real prior: fewer strokes → further right, mean in the middle.
    const h = priorHistogram(mg.prior);
    const real = rawAxisTicks(h, false, box).map((t) => t.value);
    expect(real).toEqual([...real].sort((a, b) => b - a));
    const lo = mg.prior.mean - mg.prior.sd;
    const hi = mg.prior.mean + mg.prior.sd;
    expect(valueToX(lo, { ...h, buckets: 20 }, false, box)).toBeGreaterThan(valueToX(hi, { ...h, buckets: 20 }, false, box));
    expect(valueToX(mg.prior.mean, { ...h, buckets: 20 }, false, box)).toBeCloseTo(160, 0);
  });

  it('formats big numbers compactly', () => {
    const h = { min: -6000, max: 24000, counts: Array(20).fill(1) };
    expect(rawAxisTicks(h, true, box).map((t) => t.label)).toEqual(['0', '5k', '10k', '15k', '20k']);
  });
});

describe('flight log y mapping', () => {
  it('maps 0 to the baseline and 100 to the top, clamped', () => {
    expect(flightY(0, 168)).toBe(168);
    expect(flightY(100, 168)).toBe(0);
    expect(flightY(50, 168)).toBe(84);
    expect(flightY(75, 200)).toBe(50);
    expect(flightY(-5, 168)).toBe(168);
    expect(flightY(140, 168)).toBe(0);
    expect(flightY(NaN, 168)).toBe(168);
  });
});
