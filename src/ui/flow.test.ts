import { beforeEach, describe, expect, it } from 'vitest';
import { installMemoryStorage } from '../services/testLocalStorage';
import { GAMES } from '../games/registry';
import { gameSeed } from '../core/seed';
import { loadRun, recordRaw, replayKey, saveRun } from '../services/storage';
import { loadDev, saveDev, DEV_DEFAULTS } from '../services/dev';
import { afterFinish, afterResult, initRun, lineupFor, newRun, puzzleLabel, seedFor } from './flow';

const DAY = '2026-12-10';

beforeEach(() => {
  installMemoryStorage();
});

describe('replay keys + seeds', () => {
  it('derives distinct keys and seeds per replay', () => {
    expect(replayKey(DAY, 0)).toBe(DAY);
    expect(replayKey(DAY, 2)).toBe(`${DAY}#r2`);
    const runs = [0, 1, 2, 3].map((n) => newRun(DAY, n));
    expect(runs.map((r) => r.key)).toEqual([DAY, `${DAY}#r1`, `${DAY}#r2`, `${DAY}#r3`]);
    expect(runs.map((r) => r.replay)).toEqual([0, 1, 2, 3]);
    for (const g of GAMES.filter((x) => x.ready)) {
      const seeds = runs.map((r) => seedFor(r, g.id));
      expect(new Set(seeds).size, g.id).toBe(seeds.length);
    }
    // the real daily keeps the canonical daily seed
    expect(seedFor(runs[0], 'wordhunt')).toBe(gameSeed(DAY, 'wordhunt'));
    expect(runs[2].lineup).toEqual(lineupFor(`${DAY}#r2`));
    // lineup rule still holds for replays: slot 1 is a word game
    for (const r of runs) expect(GAMES.find((g) => g.id === r.lineup[0])!.category).toBe('word');
  });

  it('resumes a stored replay run with its own key', () => {
    let r = newRun(DAY, 2);
    r = recordRaw(r, 0, 10);
    saveRun(r);
    const back = initRun(DAY);
    expect(back.replay).toBe(2);
    expect(back.key).toBe(`${DAY}#r2`);
    expect(back.results[0]?.raw).toBe(10);
  });

  it('upgrades an old stored run without key/replay to the real daily', () => {
    const r = newRun(DAY, 0) as unknown as Record<string, unknown>;
    delete r.key;
    delete r.replay;
    localStorage.setItem('dp:run', JSON.stringify(r));
    const back = loadRun(DAY, lineupFor(DAY));
    expect(back.replay).toBe(0);
    expect(back.key).toBe(DAY);
  });

  it('labels replays', () => {
    expect(puzzleLabel(10, 0)).toBe('#10');
    expect(puzzleLabel(10, 2)).toBe('#10 · replay 2');
  });
});

describe('screen flow', () => {
  it('with results off: finish → next intro, last → summary', () => {
    expect(afterFinish(0, 3, false)).toEqual({ name: 'intro', index: 1 });
    expect(afterFinish(1, 3, false)).toEqual({ name: 'intro', index: 2 });
    expect(afterFinish(2, 3, false)).toEqual({ name: 'summary' });
  });
  it('with results on: finish → result, then next', () => {
    expect(afterFinish(0, 3, true)).toEqual({ name: 'result', index: 0 });
    expect(afterResult(0, 3)).toEqual({ name: 'intro', index: 1 });
    expect(afterResult(2, 3)).toEqual({ name: 'summary' });
  });
});

describe('dev options', () => {
  it('defaults infinite ON, results OFF, and persists', () => {
    expect(loadDev()).toEqual(DEV_DEFAULTS);
    expect(DEV_DEFAULTS).toEqual({ infinite: true, showResults: false });
    saveDev({ infinite: false, showResults: true });
    expect(loadDev()).toEqual({ infinite: false, showResults: true });
    localStorage.setItem('dp:dev', '{bad');
    expect(loadDev()).toEqual(DEV_DEFAULTS);
  });
});
