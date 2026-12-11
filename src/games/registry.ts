import type { GameMeta } from '../core/types';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/**
 * Every game, ready or not. Only `ready: true` games enter the daily rotation.
 * To ship a new game: implement src/games/<id>/index.ts (default export GameModule),
 * then flip `ready` to true.
 */
export const GAMES: GameMeta[] = [
  {
    id: 'wordhunt',
    name: 'Word Hunt',
    category: 'word',
    ready: true,
    higherIsBetter: true,
    emoji: '🔤',
    howTo: 'Drag across touching letters to spell words. Longer words score way more. 60 seconds.',
    prior: { mean: 6800, sd: 3800 },
    formatScore: (n) => fmt(n),
    load: () => import('./wordhunt').then((m) => m.default),
  },
  {
    id: 'anagrams',
    name: 'Anagrams',
    category: 'word',
    ready: false,
    higherIsBetter: true,
    emoji: '🔀',
    howTo: 'Tap letters to spell words from six tiles. Longer words score far more. Find the 6-letter word! 60 seconds.',
    prior: { mean: 3500, sd: 2200 },
    formatScore: (n) => fmt(n),
    load: () => import('./anagrams').then((m) => m.default),
  },
  {
    id: 'minigolf',
    name: 'Mini Golf',
    category: 'skill',
    ready: true,
    higherIsBetter: false,
    emoji: '⛳',
    howTo: 'One long hole, par 4 or 5. Drag back from the ball to aim and set power, then let go. Fewest strokes wins.',
    prior: { mean: 5.5, sd: 1.5 },
    formatScore: (n) => `${fmt(n)} stroke${n === 1 ? '' : 's'}`,
    load: () => import('./minigolf').then((m) => m.default),
  },
  {
    id: 'archery',
    name: 'Archery',
    category: 'skill',
    ready: true,
    higherIsBetter: true,
    emoji: '🏹',
    howTo: 'Hold to draw, drag to aim, release to fire. 3 arrows, a new distance every day. Watch the wind.',
    prior: { mean: 20, sd: 4.5 },
    formatScore: (n) => `${fmt(n)} / 30`,
    load: () => import('./archery').then((m) => m.default),
  },
  {
    id: 'basketball',
    name: 'Basketball',
    category: 'skill',
    ready: false,
    higherIsBetter: true,
    emoji: '🏀',
    howTo: 'The ball starts somewhere new every shot. Swipe straight at the hoop; only direction matters. 45 seconds.',
    prior: { mean: 14, sd: 5 },
    formatScore: (n) => `${fmt(n)} baskets`,
    load: () => import('./basketball').then((m) => m.default),
  },
  {
    id: 'darts',
    name: 'Darts',
    category: 'skill',
    ready: false,
    higherIsBetter: true,
    emoji: '🎯',
    howTo: 'Pick up the dart, line it up, then swipe up at the board. Swipe speed sets the height. 9 darts.',
    prior: { mean: 170, sd: 60 },
    formatScore: (n) => `${fmt(n)} pts`,
    load: () => import('./darts').then((m) => m.default),
  },
  {
    id: 'pool',
    name: '8 Ball',
    category: 'skill',
    ready: false,
    higherIsBetter: true,
    emoji: '🎱',
    howTo: 'One turn on a mid-game table. Drag to aim, pull the power handle down to shoot, tap the cue ball to add spin. Keep sinking your group; then call a pocket for the 8.',
    prior: { mean: 0.8, sd: 1 },
    formatScore: (n) => `${fmt(n)} ball${n === 1 ? '' : 's'}`,
    load: () => import('./pool/index').then((m) => m.default),
  },
];

export const gameById = (id: string): GameMeta | undefined => GAMES.find((g) => g.id === id);
