import { useEffect } from 'react';
import type { GameDetail, GameMeta } from '../../core/types';
import { sfx } from '../../core/audio';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { SLOT_TONES } from './Home';
import { Icon } from '../components/Icon';
import { GameIcon } from '../components/GameIcon';

interface Props {
  meta: GameMeta;
  score: number;
  detail?: GameDetail;
  newBest: boolean;
  best: number | null;
  onAgain: () => void;
  onMenu: () => void;
}

export function EndlessResult({ meta, score, detail, newBest, best, onAgain, onMenu }: Props) {
  useEffect(() => {
    const id = setTimeout(() => (newBest ? sfx.good() : sfx.select(0)), 300);
    return () => clearTimeout(id);
  }, [newBest]);
  const stats = detail?.stats ?? [];

  return (
    <div className="screen result">
      <header className="bar">
        <span className="bar-spacer" />
        <span className="eyebrow">Endless</span>
        <span className="bar-spacer" />
      </header>

      <div className="result-body">
        <div className="result-head pop-in">
          <div className={`result-emoji bg-${SLOT_TONES[0]}`} aria-hidden="true">
            <GameIcon id={meta.id} size={46} />
          </div>
          <div>
            <p className="eyebrow">{meta.name}</p>
            <div className="result-score">{meta.formatScore(score)}</div>
          </div>
        </div>
        {detail?.summary && <p className="result-summary">{detail.summary}</p>}

        <Card className="rank-card">
          {newBest ? (
            <div className="rank-cheer new-best pop-in">
              <Icon name="trophy" /> New best!
            </div>
          ) : (
            <div className="rank-cheer">Your best: {best != null ? meta.formatScore(best) : '—'}</div>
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
        <Button size="lg" block variant="coral" sound="none" icon={<Icon name="replay" />} onClick={onAgain}>
          Play again
        </Button>
        <Button variant="white" block sound="back" icon={<Icon name="back" />} onClick={onMenu}>
          Back to Endless
        </Button>
      </div>
    </div>
  );
}
