/** Score normalization: raw scores → percentiles on a day's curve. */

/** Standard normal CDF (Abramowitz–Stegun approximation). */
export function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/**
 * Percentile (0–100) = share of players you beat, ties counted as half.
 * Direction-aware: for lower-is-better games, beating means having a smaller score.
 */
export function percentileOf(score: number, others: readonly number[], higherIsBetter: boolean): number {
  if (others.length === 0) return 50;
  let below = 0;
  let equal = 0;
  for (const o of others) {
    if (o === score) equal++;
    else if (higherIsBetter ? o < score : o > score) below++;
  }
  return ((below + equal / 2) / others.length) * 100;
}

/** Percentile from a normal prior. */
export function priorPercentile(score: number, prior: { mean: number; sd: number }, higherIsBetter: boolean): number {
  const z = (score - prior.mean) / prior.sd;
  const p = normCdf(z) * 100;
  return higherIsBetter ? p : 100 - p;
}

/** Below this many real scores we blend toward the prior. */
export const PRIOR_WEIGHT = 50;

/** Blend real-data percentile with prior percentile, weighting real data by sample size. */
export function blendedPercentile(
  score: number,
  others: readonly number[],
  prior: { mean: number; sd: number },
  higherIsBetter: boolean,
): number {
  const n = others.length;
  const pp = priorPercentile(score, prior, higherIsBetter);
  if (n === 0) return pp;
  const rp = percentileOf(score, others, higherIsBetter);
  const w = n / (n + PRIOR_WEIGHT);
  return w * rp + (1 - w) * pp;
}

/** Overall daily rating: mean of per-game percentiles (0–100). */
export function overallScore(percentiles: readonly number[]): number {
  if (!percentiles.length) return 0;
  return percentiles.reduce((a, b) => a + b, 0) / percentiles.length;
}

/** "Top X%" label from a percentile. */
export function topLabel(percentile: number): string {
  const top = Math.max(1, Math.ceil(100 - percentile));
  return `Top ${top}%`;
}

/** Sample `n` scores from a normal prior (for drawing a curve when data is thin). */
export function priorHistogram(prior: { mean: number; sd: number }, buckets = 20): { min: number; max: number; counts: number[] } {
  const min = prior.mean - 3 * prior.sd;
  const max = prior.mean + 3 * prior.sd;
  const counts: number[] = [];
  const w = (max - min) / buckets;
  for (let i = 0; i < buckets; i++) {
    const a = normCdf((min + i * w - prior.mean) / prior.sd);
    const b = normCdf((min + (i + 1) * w - prior.mean) / prior.sd);
    counts.push(Math.round((b - a) * 1000));
  }
  return { min, max, counts };
}
