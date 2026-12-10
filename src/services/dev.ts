/** Dev / playtest options, persisted in localStorage under `dp:dev`. */
import { readJSON, writeJSON } from './storage';

export interface DevOptions {
  /** After finishing the day, offer "Play again" with fresh random boards (offline-ranked, no streak). */
  infinite: boolean;
  /** Show the per-game result screen between games (off: go straight to the next intro). */
  showResults: boolean;
}

export const DEV_KEY = 'dp:dev';
export const DEV_DEFAULTS: DevOptions = { infinite: true, showResults: false };

export function loadDev(): DevOptions {
  const d = readJSON<Partial<DevOptions>>(DEV_KEY);
  return {
    infinite: typeof d?.infinite === 'boolean' ? d.infinite : DEV_DEFAULTS.infinite,
    showResults: typeof d?.showResults === 'boolean' ? d.showResults : DEV_DEFAULTS.showResults,
  };
}

export function saveDev(d: DevOptions): void {
  writeJSON(DEV_KEY, d);
}
