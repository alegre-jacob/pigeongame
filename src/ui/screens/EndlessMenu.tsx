import type { GameMeta } from '../../core/types';
import type { EndlessStats } from '../../services/endless';
import { Button, IconButton } from '../components/Button';
import { SLOT_TONES } from './Home';
import { Icon } from '../components/Icon';
import { GameIcon } from '../components/GameIcon';
import { uiTap } from '../sound';

interface Props {
  games: GameMeta[];
  stats: EndlessStats;
  onPick: (id: string) => void;
  onHome: () => void;
}

export function EndlessMenu({ games, stats, onPick, onHome }: Props) {
  return (
    <div className="screen endless">
      <header className="bar">
        <IconButton aria-label="Back to home" sound="back" onClick={onHome}>
          <Icon name="back" size={22} />
        </IconButton>
        <h1 className="endless-title">Endless</h1>
        <span className="bar-spacer" />
      </header>
      <p className="fine">Practice any game, as many times as you like. Fresh board every round. Not ranked, doesn't affect your streak.</p>

      <ul className="endless-list">
        {games.map((g, i) => {
          const st = stats[g.id];
          return (
            <li key={g.id} className="slide-up" style={{ animationDelay: `${60 + i * 60}ms` }}>
              <button type="button" className="endless-card card" onClick={() => {
                  uiTap();
                  onPick(g.id);
                }} aria-label={`Play ${g.name} endless`}>
                <div className={`game-emoji bg-${SLOT_TONES[i % 3]}`} aria-hidden="true">
                  <GameIcon id={g.id} size={34} />
                </div>
                <div className="game-info">
                  <div className="game-name">
                    {g.name}
                    {!g.ready && <span className="new-badge">New</span>}
                  </div>
                  <p className="endless-how">{g.howTo}</p>
                </div>
                <div className="game-state">
                  <span className="later-label">Best</span>
                  <span className="done-score">{st?.best != null ? g.formatScore(st.best) : '—'}</span>
                  {st && st.plays > 0 && <span className="later-label">{st.plays} play{st.plays === 1 ? '' : 's'}</span>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="home-cta">
        <Button variant="white" block sound="back" icon={<Icon name="home" />} onClick={onHome}>
          Back
        </Button>
      </div>
    </div>
  );
}

