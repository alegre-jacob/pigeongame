import type { GameMeta } from '../../core/types';
import { gameInfo } from '../gameInfo';
import { Button } from './Button';
import { GameIcon } from './GameIcon';
import { Icon } from './Icon';
import { Modal } from './Modal';

interface Props {
  meta: GameMeta | null;
  /** Tile tint class for the icon bubble, e.g. "bg-sky". */
  tone?: string;
  onClose: () => void;
}

/** Quick "how to play" sheet for a lineup card. Never starts the game. */
export function GameInfoModal({ meta, tone = 'bg-coral', onClose }: Props) {
  if (!meta) return null;
  const info = gameInfo(meta.id, meta.howTo);
  return (
    <Modal
      open
      className="info-modal"
      title={meta.name}
      onClose={onClose}
      header={
        <div className={`info-icon ${tone}`} aria-hidden="true">
          <GameIcon id={meta.id} size={60} />
        </div>
      }
      actions={
        <Button variant="sun" sound="back" block onClick={onClose}>
          Got it
        </Button>
      }
    >
      <div className="info-body">
        <span className={`tag tag-${meta.category}`}>{meta.category === 'word' ? 'Word game' : 'Skill game'}</span>
        <p className="info-tagline">{info.tagline}</p>
        {info.steps.length > 0 && (
          <>
            <div className="info-label">How to play</div>
            <ol className="info-steps">
              {info.steps.map((s, i) => (
                <li key={i}>
                  <span className="info-num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        {info.scoring && (
          <div className="info-score">
            <Icon name={info.scoringIcon} size={20} />
            <span>
              <b>Scoring:</b> {info.scoring}
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
}
