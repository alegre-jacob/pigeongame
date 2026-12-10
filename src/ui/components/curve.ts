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
function spline(pts: { x: number; y: number }[]): string {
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
