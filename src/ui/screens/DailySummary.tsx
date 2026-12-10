import { useEffect } from 'react';
import type { GameMeta } from '../../core/types';
import { overallScore, topLabel } from '../../core/rank';
import { sfx } from '../../core/audio';
import type { GameRecord } from '../../services/storage';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Countdown } from '../components/Countdown';
import { PigeonMark } from '../components/PigeonLogo';
import { useCountUp, useTween } from '../hooks';
import { pctColor, rankTitle } from '../ranks';
import { SLOT_TONES } from './Home';

interface Props {
  dayNum: number;
  lineup: GameMeta[];
  records: (GameRecord | null)[];
  streak: number;
  maxStreak: number;
  onShare: () => void;
  onHome: () => void;
  onRollover: () => void;
}

export function DailySummary({ dayNum, lineup, records, streak, maxStreak, onShare, onHome, onRollover }: Props) {
  const pcts = records.map((r) => r?.ranking?.percentile ?? 0);
  const overall = overallScore(pcts);
  const shown = useCountUp(Math.round(overall), 1400, 200);
  const bars = useTween(true, 900, 500);
  const rank = rankTitle(overall);

  useEffect(() => {
    const id = setTimeout(() => sfx.done(), 250);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="screen summary">
      <header className="bar">
        <Button variant="ghost" size="sm" onClick={onHome}>
          ← Home
        </Button>
        <span className="day-badge">#{dayNum}</span>
      </header>

      <div className="summary-body">
        <Card tone="sun" className="score-card pop-in">
          <PigeonMark size={64} className="score-mark bob" />
          <div className="score-label">Pigeon Score</div>
          <div className="score-big" aria-label={`Pigeon Score ${Math.round(overall)}`}>
            {shown}
          </div>
          <div className="score-top">{topLabel(overall)} overall</div>
          <div className="rank-badge">
            <span aria-hidden="true">{rank.emoji}</span> {rank.title}
          </div>
          <p className="rank-blurb">{rank.blurb}</p>
        </Card>

        <Card className="mini-rows">
          {lineup.map((g, i) => {
            const r = records[i];
            const p = r?.ranking?.percentile ?? 0;
            return (
              <div key={g.id} className="mini-row">
                <div className={`mini-emoji bg-${SLOT_TONES[i % 3]}`} aria-hidden="true">
                  {g.emoji}
                </div>
                <div className="mini-main">
                  <div className="mini-top">
                    <span className="mini-name">{g.name}</span>
                    <span className="mini-raw">{r ? g.formatScore(r.raw) : '—'}</span>
                  </div>
                  <div className="mini-bar" role="img" aria-label={`Beat ${Math.round(p)}%`}>
                    <span style={{ width: `${p * bars}%`, background: pctColor(p) }} />
                  </div>
                </div>
                <div className="mini-top-label" style={{ color: pctColor(p) }}>
                  {topLabel(p)}
                </div>
              </div>
            );
          })}
        </Card>

        <div className="streak-row">
          <div className="streak-big">
            <span aria-hidden="true">🔥</span> {streak} day streak
          </div>
          <div className="fine">Best: {maxStreak}</div>
        </div>
      </div>

      <div className="summary-cta">
        <Button size="lg" block variant="coral" icon="📣" onClick={onShare}>
          Share
        </Button>
        <Countdown label="Next pigeon in" onZero={onRollover} />
      </div>
    </div>
  );
}
