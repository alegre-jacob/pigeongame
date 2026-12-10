import { useId, useMemo } from 'react';
import type { Histogram } from '../../services/storage';
import { useTween } from '../hooks';
import { buildCurve, rawAxisTicks, xAtPercentile, yAt } from './curve';

interface Props {
  histogram: Histogram;
  percentile: number;
  higherIsBetter: boolean;
  /** Start the marker animation (e.g. once the card is visible). */
  animate?: boolean;
  delay?: number;
  color?: string;
  /** Unit word for the raw axis, e.g. "strokes". */
  unit?: string;
}

const W = 320;
const H = 180;
const BOX = { left: 14, right: W - 14, top: 44, base: 128 };

/**
 * Smoothed area curve of the day's scores, oriented so "better" is on the right.
 * The region the player beat is shaded; a "You" marker slides into place.
 * The marker sits where the shaded area equals the percentile, so picture and number always agree.
 */
export function BellCurve({ histogram, percentile, higherIsBetter, animate = true, delay = 250, color = 'var(--teal)', unit }: Props) {
  const clipId = useId().replace(/:/g, '');
  const geom = useMemo(() => buildCurve(histogram.counts, higherIsBetter, BOX), [histogram, higherIsBetter]);
  const target = useMemo(() => xAtPercentile(geom, BOX.base, percentile), [geom, percentile]);
  const ticks = useMemo(() => rawAxisTicks(histogram, higherIsBetter, BOX), [histogram, higherIsBetter]);
  const t = useTween(animate, 1300, delay);
  const x = BOX.left + (target - BOX.left) * t;
  const y = yAt(geom, x);
  const labelX = Math.max(26, Math.min(W - 26, x));

  return (
    <svg className="bell" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`You beat ${Math.round(percentile)}% of players`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={Math.max(0, x)} height={H} />
        </clipPath>
      </defs>
      {/* baseline */}
      <line x1={BOX.left - 6} x2={BOX.right + 6} y1={BOX.base} y2={BOX.base} stroke="var(--line)" strokeWidth={3} strokeLinecap="round" />
      {/* whole crowd */}
      <path d={geom.area} fill="var(--line)" opacity={0.55} />
      {/* players you beat */}
      <path d={geom.area} fill={color} clipPath={`url(#${clipId})`} />
      <path d={geom.line} fill="none" stroke="var(--ink)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {/* marker */}
      <g style={{ opacity: t > 0.02 ? 1 : 0, transition: 'opacity 200ms' }}>
        <line x1={x} x2={x} y1={BOX.base} y2={Math.min(y, BOX.base - 6)} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
        <circle cx={x} cy={Math.min(y, BOX.base - 6)} r={6.5} fill="var(--coral)" stroke="var(--ink)" strokeWidth={3} />
        <g transform={`translate(${labelX} ${Math.max(18, Math.min(y, BOX.base - 6) - 24)})`}>
          <rect x={-22} y={-13} width={44} height={24} rx={12} fill="var(--coral)" stroke="var(--ink)" strokeWidth={3} />
          <text x={0} y={4.5} textAnchor="middle" className="bell-you">
            You
          </text>
        </g>
      </g>
      {/* raw-score axis (reversed for lower-is-better games so better stays right) */}
      {ticks.map((tk) => (
        <g key={tk.value}>
          <line x1={tk.x} x2={tk.x} y1={BOX.base + 2} y2={BOX.base + 8} stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" />
          <text x={tk.x} y={BOX.base + 23} textAnchor="middle" className="bell-tick">
            {tk.label}
          </text>
        </g>
      ))}
      <text x={BOX.left} y={H - 6} className="bell-axis">
        ← worse
      </text>
      {unit && (
        <text x={W / 2} y={H - 6} textAnchor="middle" className="bell-axis">
          {unit}
        </text>
      )}
      <text x={BOX.right} y={H - 6} textAnchor="end" className="bell-axis">
        better →
      </text>
    </svg>
  );
}
