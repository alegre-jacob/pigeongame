import { mulberry32, type Rng } from '../../core/seed';

/** Trie node; children lazily allocated. */
export interface TrieNode {
  c?: (TrieNode | undefined)[];
  end?: boolean;
}

export function buildTrie(words: Iterable<string>): TrieNode {
  const root: TrieNode = {};
  for (const w of words) {
    if (w.length < 3 || w.length > 16) continue;
    let n = root;
    let ok = true;
    for (let i = 0; i < w.length; i++) {
      const k = w.charCodeAt(i) - 97;
      if (k < 0 || k > 25) {
        ok = false;
        break;
      }
      const arr = n.c ?? (n.c = new Array(26));
      n = arr[k] ?? (arr[k] = {});
    }
    if (ok) n.end = true;
  }
  return root;
}

export const SIZE = 4;
export const MIN_LEN = 3;

// Approximate English frequencies (x10). Q is excluded to avoid "Qu" tiles.
const WEIGHTS: [string, number][] = [
  ['e', 120], ['t', 90], ['a', 85], ['o', 75], ['i', 70], ['n', 68], ['s', 63], ['r', 60],
  ['h', 45], ['d', 40], ['l', 40], ['u', 30], ['c', 30], ['m', 28], ['f', 22], ['g', 20],
  ['y', 20], ['p', 20], ['w', 18], ['b', 14], ['v', 10], ['k', 8], ['j', 3], ['x', 3], ['z', 3],
];
const TOTAL = WEIGHTS.reduce((s, [, w]) => s + w, 0);

function randomLetter(rng: Rng): string {
  let r = rng() * TOTAL;
  for (const [l, w] of WEIGHTS) {
    r -= w;
    if (r < 0) return l;
  }
  return 'e';
}

export interface Board {
  /** 16 lowercase letters, row-major. */
  letters: string[];
  /** Every valid word on the board -> one tile path that spells it. */
  words: Map<string, number[]>;
}

/** Indices of the 8-neighbours of every cell. */
export const NEIGHBORS: number[][] = (() => {
  const out: number[][] = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    const r = Math.floor(i / SIZE), c = i % SIZE;
    const n: number[] = [];
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) n.push(rr * SIZE + cc);
      }
    out.push(n);
  }
  return out;
})();

export function isAdjacent(a: number, b: number): boolean {
  return NEIGHBORS[a].includes(b);
}

export function solve(letters: string[], root: TrieNode): Map<string, number[]> {
  const found = new Map<string, number[]>();
  const used = new Array<boolean>(letters.length).fill(false);
  const path: number[] = [];
  const dfs = (idx: number, node: TrieNode, word: string) => {
    const next = node.c?.[letters[idx].charCodeAt(0) - 97];
    if (!next) return;
    used[idx] = true;
    path.push(idx);
    const w = word + letters[idx];
    if (next.end && w.length >= MIN_LEN && !found.has(w)) found.set(w, path.slice());
    if (next.c) for (const nb of NEIGHBORS[idx]) if (!used[nb]) dfs(nb, next, w);
    path.pop();
    used[idx] = false;
  };
  for (let i = 0; i < letters.length; i++) dfs(i, root, '');
  return found;
}

export const MIN_WORDS = 40;

/** Deterministic: same seed + dictionary -> same board. */
export function generateBoard(seed: number, root: TrieNode): Board {
  const rng = mulberry32(seed);
  let best: Board | null = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const letters = Array.from({ length: SIZE * SIZE }, () => randomLetter(rng));
    const words = solve(letters, root);
    const board = { letters, words };
    let long = false;
    for (const w of words.keys()) if (w.length >= 6) { long = true; break; }
    if (words.size >= MIN_WORDS && long) return board;
    if (!best || words.size > best.words.size) best = board;
  }
  return best!;
}

export function wordScore(len: number): number {
  if (len < MIN_LEN) return 0;
  const table = [0, 0, 0, 100, 400, 800, 1400, 1800, 2200];
  return len < table.length ? table[len] : 2200 + (len - 8) * 400;
}

/**
 * Find a tile path (adjacent, no reuse) spelling `typed`. Among all candidates, prefer the
 * one sharing the longest prefix with `prev` (so the highlighted path stays stable while
 * typing and on backspace). Returns null when no path exists.
 */
export function resolvePath(letters: string[], typed: string, prev: number[] = []): number[] | null {
  if (!typed) return [];
  const n = typed.length;
  const want = Math.min(prev.length, n);
  let best: number[] | null = null;
  let bestScore = -1;
  const used = new Array<boolean>(letters.length).fill(false);
  const path: number[] = [];
  const dfs = (idx: number): boolean => {
    used[idx] = true;
    path.push(idx);
    let done = false;
    const k = path.length;
    if (k === n) {
      let s = 0;
      while (s < want && path[s] === prev[s]) s++;
      if (s > bestScore) {
        bestScore = s;
        best = path.slice();
      }
      done = bestScore >= want;
    } else {
      for (const nb of NEIGHBORS[idx]) {
        if (!used[nb] && letters[nb] === typed[k] && dfs(nb)) { done = true; break; }
      }
    }
    path.pop();
    used[idx] = false;
    return done;
  };
  for (let i = 0; i < letters.length; i++) if (letters[i] === typed[0] && dfs(i)) break;
  return best;
}
