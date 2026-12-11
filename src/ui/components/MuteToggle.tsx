import { useState } from 'react';
import { isMuted, setMuted, sfx } from '../../core/audio';
import { Icon } from './Icon';
import { IconButton } from './Button';

export function MuteToggle() {
  const [muted, set] = useState(isMuted);
  return (
    <IconButton
      aria-label={muted ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={muted}
      sound="none"
      onClick={() => {
        const m = !muted;
        if (m) sfx.click(); // last pop before going quiet
        setMuted(m);
        set(m);
        if (!m) sfx.click();
      }}
    >
      <Icon name={muted ? 'mute' : 'sound'} size={22} />
    </IconButton>
  );
}
