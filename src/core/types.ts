/**
 * The contract every minigame implements. The shell (UI) mounts a game into a
 * container element, feeds it a deterministic daily seed, and waits for onFinish.
 * Games own everything inside the container; they must clean up fully on unmount.
 */

export type GameCategory = 'word' | 'skill';

/** Live heads-up display state a game pushes up to the shell's top bar. */
export interface HudState {
  /** Current score text, e.g. "2,400" or "7 strokes". */
  score?: string;
  /** Seconds remaining, if the game is timed. The shell renders the clock. */
  timeLeft?: number;
  /** Small contextual line, e.g. "Hole 2 / 3" or "Wind 4 → ". */
  status?: string;
}

export interface GameContext {
  /** 32-bit seed. Same seed must produce the identical board/course/wind for every player. */
  seed: number;
  /** Call exactly once when the game is over. `score` is the raw score used for ranking. */
  onFinish(score: number, detail?: GameDetail): void;
  /** Push HUD updates whenever they change (cheap; shell dedupes). */
  onHud(hud: HudState): void;
}

/** Optional per-game breakdown shown on the result card and in share text. */
export interface GameDetail {
  /** One-line human summary, e.g. "23 words · longest: STORIES". */
  summary?: string;
  /** Small list of stats, rendered as label/value rows. */
  stats?: { label: string; value: string }[];
}

export interface GameModule {
  id: string;
  /**
   * Mount into `el` (an empty, absolutely sized container that fills the play area).
   * Returns an unmount function that must remove listeners, stop RAF loops and timers.
   */
  mount(el: HTMLElement, ctx: GameContext): () => void;
}

/** Static metadata, available without loading the game's code. */
export interface GameMeta {
  id: string;
  name: string;
  category: GameCategory;
  /** false only for stub games that are not yet playable; excluded from rotation. */
  ready: boolean;
  /** Minigolf (strokes) is false. */
  higherIsBetter: boolean;
  /** Emoji used in share text and cards. */
  emoji: string;
  /** One-line how-to shown on the intro screen. */
  howTo: string;
  /** Prior score distribution used to rank players while a day has few real scores. */
  prior: { mean: number; sd: number };
  /** Format a raw score for display, e.g. (n) => `${n} pts`. */
  formatScore(score: number): string;
  load(): Promise<GameModule>;
}
