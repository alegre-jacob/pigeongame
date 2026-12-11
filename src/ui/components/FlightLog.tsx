import { useEffect, useState } from 'react';
import type { GameMeta } from '../../core/types';
import type { GameRecord } from '../../services/storage';
import { prefersReducedMotion } from '../hooks';
import { beatPct, flightTier } from '../ranks';
import { flightY } from './curve';
import { GameIcon } from './GameIcon';
import { uiTap } from '../sound';

const PLOT_H = 168;
const GRID = [25, 50, 75];

/** Tiny flying pigeon marker (simplified PigeonMark, wings up). */
function MiniPigeon() {
  return (
    <svg width="30" height="26" viewBox="0 0 30 26" aria-hidden="true">
      <g stroke="#1F2544" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M13 12 L6 2 L17 9 Z" fill="#8F95C6" />
        <path d="M23 14 L29 10 L28 19 Z" fill="#8F95C6" />
        <ellipse cx="16" cy="16" rx="9" ry="6.5" fill="#BCC1E6" />
        <path d="M15 13 L22 4 L20 14 Z" fill="#8F95C6" />
        <circle cx="8" cy="11" r="5.5" fill="#BCC1E6" />
      </g>
      <path d="M4 15 Q8 18 12 15" fill="none" stroke="#1FB5A6" strokeWidth="2" strokeLinecap="round" />
      <path d="M3 10 L0 11.5 L3 12.5 Z" fill="#FFC23C" stroke="#1F2544" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="7" cy="10" r="1.3" fill="#1F2544" />
    </svg>
  );
}

interface Props {
  lineup: GameMeta[];
  records: (GameRecord | null)[];
}

/** Per-game percentile chart: one column per game, a pigeon perched at its percentile. */
export function FlightLog({ lineup, records }: Props) {
  const [flown, setFlown] = useState(() => prefersReducedMotion());
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setFlown(true), 250);
    return () => clearTimeout(id);
  }, []);

  const openStats = open != null ? records[open]?.detail?.stats ?? [] : [];
  const toggle = (i: number) => {
    uiTap();
    setOpen((cur) => (cur === i ? null : i));
  };

  return (
    <section className="flight card" aria-label="Flight log">
      <h2 className="flight-head">
        FLIGHT LOG <span>· higher = better</span>
      </h2>
      <div className="flight-chart">
        <div className="flight-y" style={{ height: PLOT_H }} aria-hidden="true">
          {[100, ...GRID.slice().reverse(), 0].map((v) => (
            <span key={v} style={{ top: flightY(v, PLOT_H) }}>
              {v}
            </span>
          ))}
        </div>
        <div className="flight-main">
          <div className="flight-plot" style={{ height: PLOT_H }}>
            {GRID.map((v) => (
              <div key={v} className="flight-grid" style={{ top: flightY(v, PLOT_H) }} />
            ))}
            {lineup.map((g, i) => {
              const p = records[i]?.ranking?.percentile ?? 0;
              const tier = flightTier(p);
              const y = flown ? flightY(p, PLOT_H) : PLOT_H;
              const delay = `${i * 180}ms`;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`flight-col${open === i ? ' is-open' : ''}`}
                  aria-label={`${g.name}: beat ${beatPct(p)}% of players`}
                  aria-expanded={open === i}
                  aria-controls="flight-detail"
                  tabIndex={-1 /* the label button below is the keyboard target */}
                  onClick={() => toggle(i)}
                >
                  <span
                    className={`flight-line tier-${tier}`}
                    style={{ height: PLOT_H - y, transitionDelay: delay }}
                  />
                  <span className={`flight-bird${i === lineup.length - 1 ? ' flight-bird-left' : ''}`} style={{ transform: `translateY(${y}px)`, transitionDelay: delay }}>
                    <MiniPigeon />
                    <b className={`flight-pct tier-${tier}`}>{beatPct(p)}%</b>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flight-labels">
            {lineup.map((g, i) => (
              <button
                key={g.id}
                type="button"
                className={`flight-label${open === i ? ' is-open' : ''}`}
                aria-expanded={open === i}
                aria-controls="flight-detail"
                aria-label={`${g.name}, ${records[i] ? g.formatScore(records[i]!.raw) : 'no score'}: beat ${beatPct(records[i]?.ranking?.percentile ?? 0)}% of players. Show details`}
                onClick={() => toggle(i)}
              >
                <GameIcon id={g.id} size={26} className="flight-game-icon" />
                <span className="flight-name">{g.name}</span>
                <span className="flight-raw">{records[i] ? g.formatScore(records[i]!.raw) : '—'}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {open != null && (
        <div id="flight-detail" className="flight-detail slide-up">
          <b className="flight-detail-head">
            <GameIcon id={lineup[open].id} size={22} /> {lineup[open].name}
          </b>
          {records[open]?.detail?.summary && <p>{records[open]!.detail!.summary}</p>}
          {openStats.map((s) => (
            <div key={s.label} className="stat-row">
              <span>{s.label}</span>
              <b>{s.value}</b>
            </div>
          ))}
        </div>
      )}
      <p className="fine flight-hint">Tap a game for details</p>
    </section>
  );
}
