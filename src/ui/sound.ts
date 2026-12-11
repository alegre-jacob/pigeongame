/** Central UI tap feedback: one short sound + a light haptic. Mute is handled inside sfx. */
import { haptic, sfx } from '../core/audio';

export type TapSound = 'click' | 'back' | 'coo' | 'none';

/** Call from any clickable that isn't a <Button>/<IconButton> (which already do this). */
export function uiTap(sound: TapSound = 'click'): void {
  haptic(8);
  if (sound === 'click') sfx.click();
  else if (sound === 'back') sfx.back();
  else if (sound === 'coo') sfx.coo();
}

/** Wrap a click handler so it plays the UI tap first. */
export function withTap<A extends unknown[]>(fn: ((...args: A) => void) | undefined, sound: TapSound = 'click') {
  return (...args: A) => {
    uiTap(sound);
    fn?.(...args);
  };
}
