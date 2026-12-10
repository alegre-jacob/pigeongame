// @ts-nocheck
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { buildTrie, generateBoard, isAdjacent, wordScore } from './board';

const words = readFileSync('public/words/enable.txt', 'utf8').split('\n').map((w) => w.trim()).filter(Boolean);
const trie = buildTrie(words);
const dict = new Set(words);

describe('wordhunt board', () => {
  it('is deterministic', () => {
    expect(generateBoard(123, trie).letters).toEqual(generateBoard(123, trie).letters);
    expect(generateBoard(123, trie).letters).not.toEqual(generateBoard(124, trie).letters);
  });
  it('has >=40 words, a 6+ word, valid adjacent unique paths', () => {
    for (const seed of [1, 2, 3, 99, 20261210, 4000000000]) {
      const t = performance.now();
      const b = generateBoard(seed, trie);
      const ms = performance.now() - t;
      expect(b.words.size).toBeGreaterThanOrEqual(40);
      expect([...b.words.keys()].some((w) => w.length >= 6)).toBe(true);
      for (const [w, p] of b.words) {
        expect(dict.has(w)).toBe(true);
        expect(new Set(p).size).toBe(p.length);
        expect(p.map((i) => b.letters[i]).join('')).toBe(w);
        for (let i = 1; i < p.length; i++) expect(isAdjacent(p[i - 1], p[i])).toBe(true);
      }
      console.log(seed, b.letters.join(''), b.words.size, `${ms.toFixed(0)}ms`);
    }
  });
  it('scores', () => {
    expect([3, 4, 5, 6, 7, 8, 9].map(wordScore)).toEqual([100, 400, 800, 1400, 1800, 2200, 2600]);
  });
});

import { resolvePath } from './board';

describe('resolvePath', () => {
  // row 0: t a t x ; tiles 0 and 2 are both 't', both adjacent to the 'a' at 1
  const L = 'tatxbcdefghijklm'.split('');
  const spell = (p: number[] | null) => p && p.map((i) => L[i]).join('');
  it('empty -> []', () => expect(resolvePath(L, '')).toEqual([]));
  it('handles repeated letters with multiple candidates', () => {
    const p = resolvePath(L, 'tat')!;
    expect(spell(p)).toBe('tat');
    expect(new Set(p).size).toBe(3);
    expect(resolvePath(L, 'ta')!.length).toBe(2);
  });
  it('prefers extending the current path', () => {
    expect(resolvePath(L, 't', [2])).toEqual([2]);
    expect(resolvePath(L, 'ta', [2])).toEqual([2, 1]);
    expect(resolvePath(L, 'ta', [0])).toEqual([0, 1]);
    expect(resolvePath(L, 'tat', [2, 1])).toEqual([2, 1, 0]);
    expect(resolvePath(L, 'tat', [0, 1])).toEqual([0, 1, 2]);
  });
  it('switches only when the current path cannot extend', () => {
    // prev [2,1] cannot reach x (x only touches 2) -> switches to [0,1,2,3]
    expect(resolvePath(L, 'tatx', [2, 1])).toEqual([0, 1, 2, 3]);
    expect(resolvePath(L, 'tatx', [0, 1, 2])).toEqual([0, 1, 2, 3]);
    // typed 'tx': from prev [0] cannot extend (0 not adjacent to x) -> switches to [2,3]
    expect(resolvePath(L, 'tx', [0])).toEqual([2, 3]);
  });
  it('returns null when no path', () => {
    expect(resolvePath(L, 'tz')).toBeNull();
    expect(resolvePath(L, 'ttt')).toBeNull();
    expect(resolvePath(L, 'tatt')).toBeNull(); // only two t's
  });
  it('backspace keeps the shown prefix', () => {
    expect(resolvePath(L, 'ta', [2, 1, 0])).toEqual([2, 1]);
    expect(resolvePath(L, 't', [2, 1])).toEqual([2]);
    expect(resolvePath(L, '', [2, 1])).toEqual([]);
  });
});
