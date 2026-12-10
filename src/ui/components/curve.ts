/** Pure geometry for the BellCurve component (kept separate so it can be unit tested). */

export interface CurveGeom {
  /** Curve vertices in SVG coords, left (worse) → right (better). */
  pts: { x: number; y: number }[];
  /** Smooth path for the curve line (open). */
  line: string;
  /** Closed area path down to the baseline. */
  area: string;
  /** Dense samples used for area integration and marker height. */
  samples: { x: number; y: number }[];
}

function smooth(v: number[], passes = 2): number[] {
  let a = v.slice();
  const k = [1, 4, 6, 4, 1];
  for (let p = 0; p < passes; p++) {
    a = a.map((_, i) => {
      let s = 0;
      let w = 0;
      for (let j = -2; j <= 2; j++) {
        const idx = i + j;
        if (idx < 0 || idx >= a.length) continue;
        s += a[idx] * k[j + 2];
        w += k[j + 2];
      }
      return w ? s / w : 0;
    });
  }
  return a;
}

/** Catmull-Rom spline through points, as cubic Bézier segments. */
export function spline(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export function buildCurve(
  counts: number[],
  higherIsBetter: boolean,
  box: { left: number; right: number; top: number; base: number },
): CurveGeom {
  const raw = counts.length ? counts.map((c) => Math.max(0, Number(c) || 0)) : [1];
  // Orient so "better" is always to the right.
  const ordered = higherIsBetter ? raw : raw.slice().reverse();
  const padded = [0, ...ordered, 0];
  const sm = smooth(padded).map((v, i, arr) => (i === 0 || i === arr.length - 1 ? 0 : v));
  const max = Math.max(...sm) || 1;
  const n = sm.length;
  const w = box.right - box.left;
  const h = box.base - box.top;
  const pts = sm.map((v, i) => ({ x: box.left + (i / (n - 1)) * w, y: box.base - (v / max) * h }));
  // Dense linear samples for integration (good enough at this resolution).
  const samples: { x: number; y: number }[] = [];
  const S = 240;
  for (let s = 0; s <= S; s++) {
    const f = (s / S) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    samples.push({ x: box.left + (s / S) * w, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t });
  }
  const line = spline(pts);
  const area = `${line} L${box.right},${box.base} L${box.left},${box.base} Z`;
  return { pts, line, area, samples };
}

/** x position where the area to the left equals `percentile`% of the total. */
export function xAtPercentile(g: CurveGeom, base: number, percentile: number): number {
  const s = g.samples;
  const heights = s.map((p) => Math.max(0, base - p.y));
  const cum: number[] = [0];
  for (let i = 1; i < s.length; i++) cum.push(cum[i - 1] + ((heights[i] + heights[i - 1]) / 2) * (s[i].x - s[i - 1].x));
  const total = cum[cum.length - 1] || 1;
  const target = (Math.max(0, Math.min(100, percentile)) / 100) * total;
  for (let i = 1; i < s.length; i++) {
    if (cum[i] >= target) {
      const span = cum[i] - cum[i - 1] || 1;
      return s[i - 1].x + ((target - cum[i - 1]) / span) * (s[i].x - s[i - 1].x);
    }
  }
  return s[s.length - 1].x;
}

/** Curve height (SVG y) at x. */
export function yAt(g: CurveGeom, x: number): number {
  const s = g.samples;
  if (x <= s[0].x) return s[0].y;
  for (let i = 1; i < s.length; i++) {
    if (s[i].x >= x) {
      const t = (x - s[i - 1].x) / (s[i].x - s[i - 1].x || 1);
      return s[i - 1].y + (s[i].y - s[i - 1].y) * t;
    }
  }
  return s[s.length - 1].y;
}

// ---------- raw-score axis ----------

export interface Tick {
  value: number;
  x: number;
  label: string;
}

const STEP_MULTS = [1, 1.5, 2, 2.5, 3, 4, 5];

/** "Nice" tick values inside [min, max]: prefers 5 ticks, accepts 4–6. Never below 0. */
export function niceTickValues(min: number, max: number, target = 5): number[] {
  const lo = Math.max(0, min);
  const hi = max;
  if (!(hi > lo)) return [lo];
  const roughExp = Math.floor(Math.log10((hi - lo) / target));
  let best: number[] = [];
  let bestScore = Infinity;
  for (let e = roughExp - 1; e <= roughExp + 1; e++) {
    for (const m of STEP_MULTS) {
      const step = m * Math.pow(10, e);
      const vals: number[] = [];
      for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) vals.push(+v.toFixed(6));
      if (vals.length < 2) continue;
      // Prefer 4–6 ticks, then closest to target, then integer-friendly multipliers.
      const score = (vals.length >= 4 && vals.length <= 6 ? 0 : 10) + Math.abs(vals.length - target) + (Number.isInteger(m) ? 0 : 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = vals;
      }
    }
  }
  return best;
}

/**
 * x for a raw value on a curve built by buildCurve from `buckets` histogram buckets over [min, max].
 * Bucket i's centre sits at padded vertex i+1; lower-is-better curves are mirrored so better is right.
 */
export function valueToX(
  v: number,
  hist: { min: number; max: number; buckets: number },
  higherIsBetter: boolean,
  box: { left: number; right: number },
): number {
  const nb = Math.max(1, hist.buckets);
  const w = (hist.max - hist.min) / nb || 1;
  const f = (v - hist.min) / w + 0.5; // padded index, ascending
  const idx = higherIsBetter ? f : nb + 1 - f;
  return box.left + (idx / (nb + 1)) * (box.right - box.left);
}

/** Compact number for tick labels: 12000 → "12k". */
export function compactNumber(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (a >= 1e4 || (a >= 1000 && n % 1000 === 0)) return `${+(n / 1000).toFixed(1)}k`;
  return `${+n.toFixed(1)}`;
}

export function rawAxisTicks(
  hist: { min: number; max: number; counts: number[] },
  higherIsBetter: boolean,
  box: { left: number; right: number },
): Tick[] {
  const buckets = hist.counts.length || 1;
  return niceTickValues(hist.min, hist.max)
    .map((value) => ({ value, x: valueToX(value, { ...hist, buckets }, higherIsBetter, box), label: compactNumber(value) }))
    .sort((a, b) => a.x - b.x);
}

// ---------- flight log ----------

/** Pixel offset from the top of a plot of height `h` for percentile p (0 bottom, 100 top). */
export function flightY(p: number, h: number): number {
  const c = Math.max(0, Math.min(100, Number.isFinite(p) ? p : 0));
  return (1 - c / 100) * h;
}
