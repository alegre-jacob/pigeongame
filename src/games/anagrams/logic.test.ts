// @ts-nocheck
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseDictionary, makePuzzle, wordScore, usesTiles, isValidWord, MIN_SUBWORDS } from './logic';

const dict = parseDictionary(readFileSync('public/words/enable.txt', 'utf8'));
const seeds = [1, 2, 3, 123, 99999, 20261210, 4000000000];

describe('anagrams logic', () => {
  it('is deterministic per seed and varies across seeds', () => {
    expect(makePuzzle(123, dict).letters).toEqual(makePuzzle(123, dict).letters);
    const bases = new Set(seeds.map((s) => makePuzzle(s, dict).base));
    expect(bases.size).toBeGreaterThan(3);
  });
  it('letters form a valid 6-letter word with plenty of sub-words', () => {
    for (const s of seeds) {
      const p = makePuzzle(s, dict);
      expect(p.letters).toHaveLength(6);
      expect(p.letters.slice().sort().join('')).toBe(p.base.split('').sort().join(''));
      expect(dict.has(p.base)).toBe(true);
      expect(p.words.has(p.base)).toBe(true);
      expect(p.words.size).toBeGreaterThanOrEqual(MIN_SUBWORDS);
      expect(p.sixes).toContain(p.base);
      expect(p.letters.join('')).not.toBe(p.base);
    }
  });
  it('scoring table', () => {
    expect([3, 4, 5, 6].map(wordScore)).toEqual([100, 400, 1200, 2000]);
    expect(wordScore(2)).toBe(0);
  });
  it('validates words against the tile multiset', () => {
    const tiles = 'planet'.split('');
    expect(usesTiles('plane', tiles)).toBe(true);
    expect(usesTiles('planes', tiles)).toBe(false);
    expect(usesTiles('tent', tiles)).toBe(false); // only one t... and one n, one e
    expect(isValidWord('plant', tiles, dict)).toBe(true);
    expect(isValidWord('ant', tiles, dict)).toBe(true);
    expect(isValidWord('an', tiles, dict)).toBe(false);
    expect(isValidWord('xyzzy', tiles, dict)).toBe(false);
    expect(isValidWord('planet', tiles, dict)).toBe(true);
    expect(isValidWord('lppant', tiles, dict)).toBe(false);
  });
});
