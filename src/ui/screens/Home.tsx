import type { GameMeta } from '../../core/types';
import { topLabel } from '../../core/rank';
import type { RunState } from '../../services/storage';
import { prettyDay } from '../../services/dates';
import { Button } from '../components/Button';
import { Countdown } from '../components/Countdown';
import { MuteToggle } from '../components/MuteToggle';
import { PigeonLogo } from '../components/PigeonLogo';
import { pctColor } from '../ranks';

export const SLOT_TONES = ['coral', 'sky', 'grape'] as const;

interface Props {
  day: string;
  dayNum: number;
  lineup: GameMeta[];
  run: RunState;
  streak: number;
  onPlay: () => void;
  onRollover: () => void;
}

export function Home({ day, dayNum, lineup, run, streak, onPlay, onRollover }: Props) {
  const next = run.results.findIndex((r) => r == null);
  const complete = next === -1;
  const started = run.results.some(Boolean) || run.started != null;
  const cta = complete ? 'See results' : started ? 'Continue' : 'Play';

  return (
    <div className="screen home">
      <header className="home-top">
        <div className={`streak-chip${streak > 0 ? ' streak-on' : ''}`} aria-label={`${streak} day streak`}>
          <span aria-hidden="true">🔥</span>
          <b>{streak}</b>
        </div>
        <MuteToggle />
      </header>

      <div className="home-hero pop-in">
        <PigeonLogo size="lg" />
        <div className="home-day">
          <span className="day-badge">#{dayNum}</span>
          <span className="home-date">{prettyDay(day)}</span>
        </div>
      </div>

      <ol className="lineup">
        {lineup.map((g, i) => {
          const rec = run.results[i];
          const isNext = i === next;
          const pct = rec?.ranking?.percentile;
          return (
            <li
              key={g.id}
              className={`game-card card slide-up${rec ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
              style={{ animationDelay: `${80 + i * 70}ms` }}
            >
              <div className={`game-emoji bg-${SLOT_TONES[i % 3]}`} aria-hidden="true">
                {g.emoji}
              </div>
              <div className="game-info">
                <div className="game-name">{g.name}</div>
                <span className={`tag tag-${g.category}`}>{g.category === 'word' ? 'Word' : 'Skill'}</span>
              </div>
              <div className="game-state">
                {rec ? (
                  <>
                    <span className="done-check">Done ✓</span>
                    <span className="done-score">{g.formatScore(rec.raw)}</span>
                    {pct != null && (
                      <span className="done-top" style={{ color: pctColor(pct) }}>
                        {topLabel(pct)}
                      </span>
                    )}
                  </>
                ) : isNext ? (
                  <span className="next-label">Up next</span>
                ) : (
                  <span className="later-label">Game {i + 1}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="home-cta">
        <Button size="lg" block variant={complete ? 'teal' : 'coral'} onClick={onPlay}>
          {cta}
        </Button>
      </div>

      <footer className="home-foot">
        <Countdown onZero={onRollover} />
        <p className="fine">Three tiny games. One score. Same puzzles for everyone, every day.</p>
      </footer>
    </div>
  );
}
