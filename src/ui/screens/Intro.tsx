import type { GameMeta } from '../../core/types';
import { Button, IconButton } from '../components/Button';
import { Card } from '../components/Card';
import { ProgressPips } from '../components/ProgressPips';
import { SLOT_TONES } from './Home';
import { Icon } from '../components/Icon';
import { GameIcon } from '../components/GameIcon';

interface Props {
  meta: GameMeta;
  index: number;
  total: number;
  done: boolean[];
  onStart: () => void;
  onHome: () => void;
  /** Endless mode: no daily progress, unlimited retries. */
  endless?: boolean;
}

export function Intro({ meta, index, total, done, onStart, onHome, endless }: Props) {
  return (
    <div className="screen intro">
      <header className="bar">
        <IconButton aria-label="Back to home" sound="back" onClick={onHome}>
          <Icon name="back" size={22} />
        </IconButton>
        {endless ? <span className="eyebrow">Endless</span> : <ProgressPips total={total} current={index} done={done} />}
        <span className="bar-spacer" />
      </header>

      <div className="intro-body">
        <p className="eyebrow">{endless ? 'Endless mode' : `Game ${index + 1} of ${total}`}</p>
        <div className={`intro-emoji bg-${SLOT_TONES[index % 3]} bob`} aria-hidden="true">
          <GameIcon id={meta.id} size={76} />
        </div>
        <h1 className="intro-title">{meta.name}</h1>
        <span className={`tag tag-${meta.category}`}>{meta.category === 'word' ? 'Word game' : 'Skill game'}</span>
        <Card className="howto slide-up">
          <div className="howto-label">How to play</div>
          <p>{meta.howTo}</p>
        </Card>
        <p className="fine">{endless ? 'Just for fun: not ranked, play as often as you like.' : 'One shot only. Your first score counts!'}</p>
      </div>

      <div className="intro-cta">
        <Button size="lg" block variant="coral" sound="none" icon={<Icon name="play" />} onClick={onStart}>
          Start
        </Button>
      </div>
    </div>
  );
}
