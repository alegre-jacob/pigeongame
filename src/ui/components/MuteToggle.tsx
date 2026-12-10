import { useState } from 'react';
import { isMuted, setMuted, sfx } from '../../core/audio';
import { IconButton } from './Button';

export function MuteToggle() {
  const [muted, set] = useState(isMuted);
  return (
    <IconButton
      aria-label={muted ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={muted}
      onClick={() => {
        const m = !muted;
        setMuted(m);
        set(m);
        if (!m) sfx.select(4);
      }}
    >
      {muted ? '🔇' : '🔊'}
    </IconButton>
  );
}
