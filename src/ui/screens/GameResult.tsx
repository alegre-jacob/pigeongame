import { useEffect } from 'react';
import type { GameMeta } from '../../core/types';
import { betterThanLabel, topLabel } from '../../core/rank';
import { sfx } from '../../core/audio';
import type { GameRecord } from '../../services/storage';
import { BellCurve } from '../components/BellCurve';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ProgressPips } from '../components/ProgressPips';
import { pctColor } from '../ranks';
import { SLOT_TONES } from './Home';
import { GameIcon } from '../components/GameIcon';

interface Props {
  meta: GameMeta;
  index: number;
  total: number;
  done: boolean[];
  record: GameRecord;
  onNext: () => void;
}

/** Unit word from formatScore, e.g. "strokes" from "0 strokes" (empty for bare numbers). */
function unitOf(meta: GameMeta): string {
  return meta.formatScore(0).replace(/^[\d.,\s]+/, '').trim();
}

function cheer(p: number): string {
  if (p >= 95) return 'Incredible!';
  if (p >= 80) return 'Fantastic!';
  if (p >= 60) return 'Nice one!';
  if (p >= 40) return 'Solid!';
  if (p >= 20) return 'Not bad!';
  return 'Shake it off!';
}

export function GameResult({ meta, index, total, done, record, onNext }: Props) {
  const ranking = record.ranking;
  const isLast = index >= total - 1;
  const pct = ranking?.percentile;

  useEffect(() => {
    if (pct == null) return;
    const id = setTimeout(() => (pct >= 50 ? sfx.good() : sfx.select(0)), 350);
    return () => clearTimeout(id);
  }, [pct]);

  const stats = record.detail?.stats ?? [];

  return (
    <div className="screen result">
      <header className="bar">
        <span className="bar-spacer" />
        <ProgressPips total={total} current={index} done={done} />
        <span className="bar-spacer" />
      </header>

      <div className="result-body">
        <div className="result-head pop-in">
          <div className={`result-emoji bg-${SLOT_TONES[index % 3]}`} aria-hidden="true">
            <GameIcon id={meta.id} size={46} />
          </div>
          <div>
            <p className="eyebrow">{meta.name}</p>
            <div className="result-score">{meta.formatScore(record.raw)}</div>
          </div>
        </div>
        {record.detail?.summary && <p className="result-summary">{record.detail.summary}</p>}

        <Card className="rank-card">
          {ranking && pct != null ? (
            <>
              <div className="rank-row">
                <div className="rank-cheer">{cheer(pct)}</div>
                {pct >= 50 && (
                  <span className="top-chip" style={{ background: pctColor(pct) }}>
                    {topLabel(pct)}
                  </span>
                )}
              </div>
              <div className="rank-better pop-in">{betterThanLabel(pct)}</div>
              <BellCurve
                histogram={ranking.histogram}
                percentile={pct}
                higherIsBetter={meta.higherIsBetter}
                color={pctColor(pct)}
                unit={unitOf(meta)}
              />
              <p className="fine rank-note">
                {ranking.n >= 1
                  ? `Ranked against ${ranking.n.toLocaleString('en-US')} other player${ranking.n === 1 ? '' : 's'} today${ranking.n < 50 ? ' (early bird, still settling)' : ''}.`
                  : 'Early bird! Ranked against the expected curve until more players finish.'}
              </p>
            </>
          ) : (
            <div className="skeleton-wrap" aria-busy="true" aria-label="Ranking your score">
              <div className="skeleton sk-line sk-wide" />
              <div className="skeleton sk-curve" />
              <div className="skeleton sk-line" />
            </div>
          )}
        </Card>

        {stats.length > 0 && (
          <Card flat className="stats">
            {stats.map((s) => (
              <div key={s.label} className="stat-row">
                <span>{s.label}</span>
                <b>{s.value}</b>
              </div>
            ))}
          </Card>
        )}
      </div>

      <div className="result-cta">
        <Button size="lg" block variant={isLast ? 'teal' : 'coral'} onClick={onNext} disabled={!ranking}>
          {isLast ? 'See your day' : 'Next game'}
        </Button>
      </div>
    </div>
  );
}
