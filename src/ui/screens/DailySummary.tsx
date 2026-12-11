import { useEffect } from 'react';
import type { GameMeta } from '../../core/types';
import { betterThanLabel, overallPercentile, overallScore } from '../../core/rank';
import { sfx } from '../../core/audio';
import type { GameRecord } from '../../services/storage';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Countdown } from '../components/Countdown';
import { FlightLog } from '../components/FlightLog';
import { OverallCurve } from '../components/OverallCurve';
import { useTween } from '../hooks';
import { Icon } from '../components/Icon';
import { isPriorBased, rankTitle } from '../ranks';

interface Props {
  /** "#10" or "#10 · replay 2". */
  label: string;
  /** Present when dev infinite play is on: replaces the countdown with "Play again". */
  onPlayAgain?: () => void;
  lineup: GameMeta[];
  records: (GameRecord | null)[];
  streak: number;
  maxStreak: number;
  onShare: () => void;
  onHome: () => void;
  onRollover: () => void;
}

export function DailySummary({ label, onPlayAgain, lineup, records, streak, maxStreak, onShare, onHome, onRollover }: Props) {
  const overall = overallScore(records.map((r) => r?.ranking?.percentile ?? 0));
  const rounded = Math.round(overall);
  const t = useTween(true, 1400, 200);
  const rank = rankTitle(overall);
  const better = overallPercentile(overall);

  useEffect(() => {
    const id = setTimeout(() => sfx.done(), 250);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="screen summary">
      <header className="bar">
        <Button variant="ghost" size="sm" sound="back" icon={<Icon name="back" size={20} />} onClick={onHome}>
          Home
        </Button>
        <span className="day-badge">{label}</span>
      </header>

      <div className="summary-body">
        <Card tone="sun" className="score-card pop-in">
          <div className="score-label">Pigeon Score</div>
          <div className="score-big" aria-label={`Pigeon Score ${rounded}`}>
            {Math.round(rounded * t)}
          </div>
          <OverallCurve score={overall} t={t} />
          <div className="score-better">{betterThanLabel(better)}</div>
          <div className="rank-badge">
            <Icon name={rank.icon} size={22} className="rank-icon" /> {rank.title}
          </div>
          <p className="rank-blurb">{rank.blurb}</p>
          {isPriorBased(records) && <p className="score-caption">Based on expected scores until enough players finish today.</p>}
        </Card>

        <FlightLog lineup={lineup} records={records} />

        <div className="streak-row">
          <div className="streak-big">
            <Icon name="flame" size={22} className="flame-icon" /> {streak} day streak
          </div>
          <div className="fine">Best: {maxStreak}</div>
        </div>
      </div>

      <div className="summary-cta">
        <Button size="lg" block variant="coral" icon={<Icon name="share" />} onClick={onShare}>
          Share
        </Button>
        {onPlayAgain ? (
          <Button size="lg" block variant="grape" icon={<Icon name="replay" />} onClick={onPlayAgain}>
            Play again
          </Button>
        ) : (
          <Countdown label="Next pigeon in" onZero={onRollover} />
        )}
      </div>
    </div>
  );
}
