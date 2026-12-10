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
