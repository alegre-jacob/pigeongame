import type { DevOptions } from '../../services/dev';
import { Button } from './Button';
import { Modal } from './Modal';
import { uiTap } from '../sound';

interface Props {
  open: boolean;
  options: DevOptions;
  onChange: (patch: Partial<DevOptions>) => void;
  onReset: () => void;
  onClose: () => void;
}

function Toggle({ label, hint, checked, onToggle }: { label: string; hint: string; checked: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="dev-toggle" onClick={() => {
        uiTap();
        onToggle();
      }}>
      <span className="dev-toggle-text">
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <span className={`switch${checked ? ' on' : ''}`} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/** Playtest options (gear on Home). Saved to localStorage `dp:dev`. */
export function DevPanel({ open, options, onChange, onReset, onClose }: Props) {
  return (
    <Modal
      open={open}
      title="Dev options"
      onClose={onClose}
      actions={
        <Button variant="sun" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="dev-list">
        <Toggle
          label="Infinite play"
          hint="Play again with new boards after finishing. Replays rank offline and skip streaks."
          checked={options.infinite}
          onToggle={() => onChange({ infinite: !options.infinite })}
        />
        <Toggle
          label="Show results between games"
          hint="Off: go straight to the next game. Details live in the flight log."
          checked={options.showResults}
          onToggle={() => onChange({ showResults: !options.showResults })}
        />
        <Button variant="white" size="sm" onClick={onReset}>
          Reset today's progress
        </Button>
      </div>
    </Modal>
  );
}
