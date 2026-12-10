import type { GameMeta } from './types';
import { GAMES } from '../games/registry';
import { hashString, mulberry32, shuffle } from './seed';

/**
 * The day's lineup: slot 1 is always a word game, slots 2–3 are distinct skill games.
 * Only `ready` games are eligible. Deterministic per date.
 */
export function dailyLineup(day: string, games: readonly GameMeta[] = GAMES): GameMeta[] {
  const rng = mulberry32(hashString(`lineup:${day}`));
  const words = games.filter((g) => g.ready && g.category === 'word');
  const skills = games.filter((g) => g.ready && g.category === 'skill');
  if (!words.length) throw new Error('No ready word game');
  if (skills.length < 2) throw new Error('Need at least 2 ready skill games');
  const word = shuffle(rng, words)[0];
  const [a, b] = shuffle(rng, skills);
  return [word, a, b];
}
