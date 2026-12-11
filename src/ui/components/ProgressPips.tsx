import { Icon } from './Icon';

interface Props {
  total: number;
  /** Index of the game currently in focus (highlighted). */
  current: number;
  done: boolean[];
  size?: 'sm' | 'md';
}

export function ProgressPips({ total, current, done, size = 'md' }: Props) {
  return (
    <div className={`pips pips-${size}`} role="img" aria-label={`Game ${Math.min(current + 1, total)} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`pip${done[i] ? ' pip-done' : ''}${i === current && !done[i] ? ' pip-current' : ''}`}>
          {done[i] ? <Icon name="check" size={size === 'sm' ? 10 : 14} strokeWidth={3.5} /> : null}
        </span>
      ))}
    </div>
  );
}
