import { mulberry32, shuffle } from '../../core/seed';

export const MIN_LEN = 3;
export const MAX_LEN = 6;
/** A 6-letter base word needs at least this many valid 3-6 letter sub-anagrams (itself included). */
export const MIN_SUBWORDS = 55;

const SCORES: Record<number, number> = { 3: 100, 4: 400, 5: 1200, 6: 2000 };
export const wordScore = (len: number) => SCORES[len] ?? 0;

/** Parse the ENABLE list into a set of lowercase a-z words of length 3-6. */
export function parseDictionary(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.split('\n')) {
    const w = raw.trim().toLowerCase();
    if (w.length >= MIN_LEN && w.length <= MAX_LEN && /^[a-z]+$/.test(w)) out.add(w);
  }
  return out;
}

const sortLetters = (w: string) => w.split('').sort().join('');

/** Map from sorted-letter signature to the words with those letters. */
export function buildSignatures(words: Iterable<string>): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const w of words) {
    const k = sortLetters(w);
    const a = m.get(k);
    if (a) a.push(w);
    else m.set(k, [w]);
  }
  return m;
}

/** All dictionary words (3-6 letters) buildable from `letters`, each tile used at most once. */
export function subWords(letters: string, sigs: Map<string, string[]>): string[] {
  const s = sortLetters(letters);
  const seen = new Set<string>();
  const out: string[] = [];
  for (let mask = 1; mask < 1 << s.length; mask++) {
    let sig = '';
    for (let i = 0; i < s.length; i++) if (mask & (1 << i)) sig += s[i];
    if (sig.length < MIN_LEN || seen.has(sig)) continue;
    seen.add(sig);
    const hit = sigs.get(sig);
    if (hit) out.push(...hit);
  }
  return out;
}

/** Heuristic for "common-ish": plenty of sub-words, and no rare letters. */
/** Hand-picked obscure words that slip through the heuristic. */
const BLOCKLIST = new Set(['epacts', 'yauper', 'abaser', 'almner', 'ampuls', 'arbute', 'argols', 'boride', 'carses', 'chelas', 'dehort', 'durocs', 'femora', 'foehns', 'galeas', 'gentil', 'girons', 'gledes', 'gorals', 'haeres', 'ingate', 'lagend', 'lamias', 'lanose', 'lianes', 'ligans', 'lunets', 'moline', 'mutons', 'nasial', 'orache', 'osprey', 'outsin', 'pardee', 'peasen', 'peones', 'pilose', 'pished', 'ragees', 'ratite', 'renail', 'riatas', 'sarges', 'semina', 'sepias', 'slatey', 'solate', 'spaits', 'tabued', 'terbia', 'threap', 'trigos', 'upsend', 'urbane']);
const RARE = /[jqxzkvw]/;
const vowelCount = (w: string) => (w.match(/[aeiou]/g) ?? []).length;

export function baseCandidates(words: Set<string>, sigs = buildSignatures(words)): string[] {
  const out: string[] = [];
  for (const w of words) {
    if (w.length !== MAX_LEN || RARE.test(w) || BLOCKLIST.has(w)) continue;
    const v = vowelCount(w);
    if (v < 2 || v > 3) continue;
    if (subWords(w, sigs).length >= MIN_SUBWORDS) out.push(w);
  }
  return out.sort();
}

export interface Puzzle {
  base: string;
  /** Tile letters in shuffled order (never equal to base). */
  letters: string[];
  /** Every valid word buildable from the tiles. */
  words: Set<string>;
  /** Valid 6-letter words (anagram group of base). */
  sixes: string[];
}

export function makePuzzle(seed: number, words: Set<string>): Puzzle {
  const sigs = buildSignatures(words);
  const cands = baseCandidates(words, sigs);
  const rng = mulberry32(seed);
  const base = cands[Math.floor(rng() * cands.length)];
  let letters = shuffle(rng, base.split(''));
  for (let i = 0; i < 8 && letters.join('') === base; i++) letters = shuffle(rng, base.split(''));
  const all = subWords(base, sigs);
  return { base, letters, words: new Set(all), sixes: all.filter((w) => w.length === MAX_LEN).sort() };
}

/** True if `word` can be spelled using each tile at most once. */
export function usesTiles(word: string, tiles: readonly string[]): boolean {
  const pool = new Map<string, number>();
  for (const t of tiles) pool.set(t, (pool.get(t) ?? 0) + 1);
  for (const ch of word) {
    const n = pool.get(ch) ?? 0;
    if (n <= 0) return false;
    pool.set(ch, n - 1);
  }
  return true;
}

export function isValidWord(word: string, tiles: readonly string[], dict: Set<string>): boolean {
  return word.length >= MIN_LEN && word.length <= MAX_LEN && usesTiles(word, tiles) && dict.has(word);
}
