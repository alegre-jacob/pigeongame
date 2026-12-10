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
