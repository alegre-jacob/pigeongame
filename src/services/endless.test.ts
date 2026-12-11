import { beforeEach, describe, expect, it } from 'vitest';
import { installMemoryStorage } from './testLocalStorage';
import { ENDLESS_KEY, applyEndless, isNewBest, loadEndless, randomSeed, recordEndless } from './endless';
import { KEYS } from './storage';

let mem: Map<string, string>;
beforeEach(() => {
  mem = installMemoryStorage();
});

describe('endless bests', () => {
  it('first play is a best', () => {
    expect(isNewBest(null, 10, true)).toBe(true);
    expect(isNewBest(undefined, 10, false)).toBe(true);
  });

  it('higher-is-better', () => {
    let r = applyEndless({}, 'archery', 70, true);
    expect(r.newBest).toBe(true);
    r = applyEndless(r.stats, 'archery', 60, true);
    expect(r.newBest).toBe(false);
    expect(r.stats.archery).toEqual({ best: 70, plays: 2 });
    r = applyEndless(r.stats, 'archery', 70, true);
    expect(r.newBest).toBe(false); // ties are not a new best
    r = applyEndless(r.stats, 'archery', 81, true);
    expect(r.newBest).toBe(true);
    expect(r.previousBest).toBe(70);
    expect(r.stats.archery).toEqual({ best: 81, plays: 4 });
  });

  it('lower-is-better (minigolf)', () => {
    let r = applyEndless({}, 'minigolf', 5, false);
    expect(r.newBest).toBe(true);
    r = applyEndless(r.stats, 'minigolf', 7, false);
    expect(r.newBest).toBe(false);
    expect(r.stats.minigolf.best).toBe(5);
    r = applyEndless(r.stats, 'minigolf', 3, false);
    expect(r.newBest).toBe(true);
    expect(r.stats.minigolf).toEqual({ best: 3, plays: 3 });
  });

  it('keeps games independent and persists', () => {
    recordEndless('archery', 70, true);
    recordEndless('minigolf', 4, false);
    const s = loadEndless();
    expect(s.archery.best).toBe(70);
    expect(s.minigolf.best).toBe(4);
    expect(mem.has(ENDLESS_KEY)).toBe(true);
  });

  it('never touches daily keys', () => {
    recordEndless('archery', 70, true);
    for (const k of Object.values(KEYS)) expect(mem.has(k)).toBe(false);
  });

  it('survives corrupt storage', () => {
    mem.set(ENDLESS_KEY, '{nope');
    expect(loadEndless()).toEqual({});
    mem.set(ENDLESS_KEY, JSON.stringify({ a: { best: 'x', plays: -2 }, b: 5 }));
    expect(loadEndless()).toEqual({ a: { best: null, plays: 0 } });
  });

  it('random seeds are uint32', () => {
    for (let i = 0; i < 20; i++) {
      const s = randomSeed();
      expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
    }
  });
});
