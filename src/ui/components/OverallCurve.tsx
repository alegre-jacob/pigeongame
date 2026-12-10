import { useId, useMemo } from 'react';
import { overallCurve } from '../../core/rank';
import { spline } from './curve';

const W = 320;
const H = 150;
const BOX = { left: 16, right: W - 16, top: 34, base: 112 };
const TICKS = [0, 20, 40, 60, 80, 100];

interface Props {
  /** Player's Pigeon Score, 0–100. */
  score: number;
  /** 0→1 animation progress for the marker sweep. */
  t: number;
}

/** Wide curve of everyone's expected Pigeon Score with the player's position marked. */
export function OverallCurve({ score, t }: Props) {
  const clipId = useId().replace(/:/g, '');
  const geom = useMemo(() => {
    const raw = overallCurve();
    const maxY = Math.max(...raw.map((p) => p.y)) || 1;
    const pts = raw.map((p) => ({
      x: BOX.left + (p.x / 100) * (BOX.right - BOX.left),
      y: BOX.base - (p.y / maxY) * (BOX.base - BOX.top),
    }));
    const coarse = pts.filter((_, i) => i % 4 === 0 || i === pts.length - 1);
    const line = spline(coarse);
    return { pts, line, area: `${line} L${BOX.right},${BOX.base} L${BOX.left},${BOX.base} Z` };
  }, []);

  const s = Math.max(0, Math.min(100, score)) * t;
  const x = BOX.left + (s / 100) * (BOX.right - BOX.left);
  const f = (s / 100) * (geom.pts.length - 1);
  const i = Math.min(geom.pts.length - 2, Math.floor(f));
  const y = geom.pts[i].y + (geom.pts[i + 1].y - geom.pts[i].y) * (f - i);
  const dotY = Math.min(y, BOX.base - 6);
  const labelX = Math.max(26, Math.min(W - 26, x));

  return (
    <svg className="overall-curve" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Your Pigeon Score of ${Math.round(score)} on everyone's curve`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={Math.max(0, x)} height={H} />
        </clipPath>
      </defs>
      <path d={geom.area} fill="rgba(255,255,255,.55)" />
      <path d={geom.area} fill="var(--coral)" clipPath={`url(#${clipId})`} />
      <path d={geom.line} fill="none" stroke="var(--ink)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      <line x1={BOX.left - 4} x2={BOX.right + 4} y1={BOX.base} y2={BOX.base} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
      {TICKS.map((v) => {
        const tx = BOX.left + (v / 100) * (BOX.right - BOX.left);
        return (
          <g key={v}>
            <line x1={tx} x2={tx} y1={BOX.base} y2={BOX.base + 7} stroke="var(--ink)" strokeWidth={2.5} strokeLinecap="round" />
            <text x={tx} y={BOX.base + 22} textAnchor="middle" className="oc-tick">
              {v}
            </text>
          </g>
        );
      })}
      <g style={{ opacity: t > 0.02 ? 1 : 0 }}>
        <line x1={x} x2={x} y1={BOX.base} y2={dotY} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
        <circle cx={x} cy={dotY} r={7} fill="#fff" stroke="var(--ink)" strokeWidth={3} />
        <g transform={`translate(${labelX} ${Math.max(16, dotY - 24)})`}>
          <rect x={-23} y={-12} width={46} height={23} rx={11.5} fill="var(--ink)" />
          <text x={0} y={4.5} textAnchor="middle" className="oc-you">
            YOU
          </text>
        </g>
      </g>
    </svg>
  );
}
