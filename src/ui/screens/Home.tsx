import { useCallback, useState } from 'react';
import type { GameMeta } from '../../core/types';
import { GameInfoModal } from '../components/GameInfoModal';
import { uiTap } from '../sound';
import type { RunState } from '../../services/storage';
import { prettyDay } from '../../services/dates';
import { Button, IconButton } from '../components/Button';
import { Countdown } from '../components/Countdown';
import { MuteToggle } from '../components/MuteToggle';
import { PigeonLogo } from '../components/PigeonLogo';
import { Icon } from '../components/Icon';
import { GameIcon } from '../components/GameIcon';
import { beatPct, pctColor } from '../ranks';

export const SLOT_TONES = ['coral', 'sky', 'grape'] as const;

interface Props {
  day: string;
  /** "#10" or "#10 · replay 2". */
  label: string;
  lineup: GameMeta[];
  run: RunState;
  streak: number;
  /** Dev infinite play: completed days offer "Play again". */
  infinite: boolean;
  onPlay: () => void;
  onPlayAgain: () => void;
  onSeeResults: () => void;
  onOpenDev: () => void;
  onEndless: () => void;
  onRollover: () => void;
}

export function Home({ day, label, lineup, run, streak, infinite, onPlay, onPlayAgain, onSeeResults, onOpenDev, onEndless, onRollover }: Props) {
  const next = run.results.findIndex((r) => r == null);
  const complete = next === -1;
  const started = run.results.some(Boolean) || run.started != null;
  const cta = complete ? 'See results' : started ? 'Continue' : 'Play';
  const again = complete && infinite;
  const [info, setInfo] = useState<number | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);

  return (
    <div className="screen home">
      <header className="home-top">
        <div className={`streak-chip${streak > 0 ? ' streak-on' : ''}`} aria-label={`${streak} day streak`}>
          <Icon name="flame" size={22} className="flame-icon" />
          <b>{streak}</b>
        </div>
        {infinite && <span className="dev-badge">DEV</span>}
        <div className="home-top-right">
          <IconButton aria-label="Dev options" onClick={onOpenDev}>
            <Icon name="settings" size={22} />
          </IconButton>
          <MuteToggle />
        </div>
      </header>

      <div className="home-hero pop-in">
        <PigeonLogo size="lg" />
        <div className="home-day">
          <span className="day-badge">{label}</span>
          <span className="home-date">{prettyDay(day)}</span>
        </div>
      </div>

      <ol className="lineup">
        {lineup.map((g, i) => {
          const rec = run.results[i];
          const isNext = i === next;
          const pct = rec?.ranking?.percentile;
          return (
            <li key={g.id} className="slide-up" style={{ animationDelay: `${80 + i * 70}ms` }}>
              <button
                type="button"
                className={`game-card card${rec ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
                aria-label={`How to play ${g.name}`}
                aria-haspopup="dialog"
                onClick={() => {
                  uiTap();
                  setInfo(i);
                }}
              >
              <div className={`game-emoji bg-${SLOT_TONES[i % 3]}`} aria-hidden="true">
                <GameIcon id={g.id} size={34} />
              </div>
              <div className="game-info">
                <div className="game-name">{g.name}</div>
                <span className="game-tagrow">
                  <span className={`tag tag-${g.category}`}>{g.category === 'word' ? 'Word' : 'Skill'}</span>
                  <span className="card-info-hint" aria-hidden="true">
                    <Icon name="info" size={16} /> How to play
                  </span>
                </span>
              </div>
              <div className="game-state">
                {rec ? (
                  <>
                    <span className="done-check">
                      Done <Icon name="check" size={13} strokeWidth={3} />
                    </span>
                    <span className="done-score">{g.formatScore(rec.raw)}</span>
                    {pct != null && (
                      <span className="done-top" style={{ color: pctColor(pct) }}>
                        Beat {beatPct(pct)}%
                      </span>
                    )}
                  </>
                ) : isNext ? (
                  <span className="next-label">Up next</span>
                ) : (
                  <span className="later-label">Game {i + 1}</span>
                )}
              </div>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="home-cta">
        {again ? (
          <>
            <Button size="lg" block variant="grape" sound="coo" icon={<Icon name="replay" />} onClick={onPlayAgain}>
              Play again
            </Button>
            <Button variant="ghost" size="sm" onClick={onSeeResults}>
              See last results
            </Button>
          </>
        ) : (
          <Button size="lg" block variant={complete ? 'teal' : 'coral'} sound={complete ? 'click' : 'coo'} icon={<Icon name={complete ? 'chart' : 'play'} />} onClick={onPlay}>
            {cta}
          </Button>
        )}
      </div>

      <div className="home-endless">
        <Button variant="ghost" size="sm" icon={<Icon name="infinity" />} onClick={onEndless}>
          Endless mode
        </Button>
      </div>

      <footer className="home-foot">
        {!again && <Countdown onZero={onRollover} />}
        <p className="fine">Three tiny games. One score. Same puzzles for everyone, every day.</p>
      </footer>
      <GameInfoModal
        meta={info != null ? lineup[info] ?? null : null}
        tone={info != null ? `bg-${SLOT_TONES[info % 3]}` : undefined}
        onClose={closeInfo}
      />
    </div>
  );
}
