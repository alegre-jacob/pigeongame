/**
 * Player-facing rules for the "How to play" sheet on Home, keyed by game id.
 * Keep this in sync with each game's actual behaviour (the registry `howTo` is the one-liner).
 */
import type { IconName } from './components/Icon';

export interface GameInfo {
  /** One-line pitch. */
  tagline: string;
  /** 2–4 short steps. */
  steps: string[];
  /** How the score works, e.g. "Fewest strokes". */
  scoring: string;
  /** Icon for the scoring line. */
  scoringIcon: IconName;
}

export const GAME_INFO: Record<string, GameInfo> = {
  wordhunt: {
    tagline: 'Find as many words as you can in a 4×4 letter grid.',
    steps: [
      'Drag across touching letters, or type on a keyboard and press Enter.',
      'Words need 3+ letters. Longer words score way more.',
      'You have 60 seconds.',
    ],
    scoring: 'Most points in 60s',
    scoringIcon: 'clock',
  },
  anagrams: {
    tagline: 'Spell as many words as you can from six letters.',
    steps: [
      'Tap letters (or type) to build a word, then press Enter.',
      'Words need 3–6 letters. Shuffle if you get stuck.',
      'There is always a 6-letter word hiding in there. You have 60 seconds.',
    ],
    scoring: 'Most points in 60s',
    scoringIcon: 'clock',
  },
  minigolf: {
    tagline: 'One hole a day, par 4 or 5.',
    steps: [
      'Drag back from anywhere to aim and set power, then release.',
      'Light-green pads boost you toward the hole; dark-green pads slow you down.',
      'Yellow bumpers bounce. The map button shows the whole hole.',
    ],
    scoring: 'Fewest strokes (capped at 10)',
    scoringIcon: 'flag',
  },
  archery: {
    tagline: "3 arrows at today's distance.",
    steps: [
      'Hold to draw, drag to aim, release to shoot.',
      'Wind changes every arrow.',
      "The red ring means time's running out.",
    ],
    scoring: 'Points out of 30',
    scoringIcon: 'target',
  },
  basketball: {
    tagline: 'Sink as many baskets as you can in 45 seconds.',
    steps: [
      'Press the ball and flick up. Power is always the same: only your swipe angle matters.',
      'Swishes get a pop, and every basket counts.',
      'The hoop starts sliding at 5 baskets and speeds up at 10, so lead your shot.',
    ],
    scoring: 'Most baskets in 45s',
    scoringIcon: 'clock',
  },
  darts: {
    tagline: 'Nine darts, three rounds. Highest total wins.',
    steps: [
      'Press the dart to pick it up and line it up under your target.',
      'Swipe up at the board. Swipe direction sets left/right; swipe speed sets the height.',
      'No aiming guide: it is all feel, and the same swipe always lands the same. Mind the Draft arrow.',
    ],
    scoring: 'Total points (max 540)',
    scoringIcon: 'target',
  },
  pool: {
    tagline: 'One turn on a mid-game table.',
    steps: [
      'Sink as many of your group as you can in one turn.',
      'Pull the cue on the left to set power. Use the spin button for spin.',
      'Clear your group, then call the pocket for the 8.',
    ],
    scoring: 'Balls sunk',
    scoringIcon: 'trophy',
  },
};

export function gameInfo(id: string, fallbackHowTo: string): GameInfo {
  return GAME_INFO[id] ?? { tagline: fallbackHowTo, steps: [], scoring: '', scoringIcon: 'trophy' };
}
