import { beforeEach, describe, expect, it } from 'vitest';
import { installMemoryStorage } from './testLocalStorage';
import {
  KEYS,
  addHistory,
  bumpStreak,
  isComplete,
  liveStreak,
  loadRun,
  markStarted,
  nextIndex,
  recordDayComplete,
  recordRanking,
  recordRaw,
  saveRun,
} from './storage';
import { priorRanking } from './scores';

const DAY = '2026-12-10';
const LINEUP = ['wordhunt', 'minigolf', 'archery'];
let mem: Map<string, string>;

beforeEach(() => {
  mem = installMemoryStorage();
});

describe('run resume', () => {
  it('starts fresh and persists', () => {
    const run = loadRun(DAY, LINEUP);
    expect(run.index).toBe(0);
    expect(run.results).toEqual([null, null, null]);
    expect(JSON.parse(mem.get(KEYS.run)!).day).toBe(DAY);
  });

  it('resumes at the next unplayed game after reload', () => {
    let run = loadRun(DAY, LINEUP);
    run = markStarted(run, 0);
    run = recordRaw(run, 0, 4200, { summary: '10 words' });
    saveRun(run);
    const reloaded = loadRun(DAY, LINEUP);
    expect(reloaded.index).toBe(1);
    expect(nextIndex(reloaded)).toBe(1);
    expect(reloaded.results[0]?.raw).toBe(4200);
    expect(reloaded.results[0]?.detail?.summary).toBe('10 words');
    expect(reloaded.started).toBeNull();
  });

  it('a started-but-unfinished game is replayed from scratch', () => {
    let run = loadRun(DAY, LINEUP);
    run = recordRaw(run, 0, 100);
    run = markStarted(run, 1);
    saveRun(run);
    const reloaded = loadRun(DAY, LINEUP);
    expect(reloaded.started).toBe(1);
    expect(nextIndex(reloaded)).toBe(1); // game 2 again, not game 3
    expect(reloaded.results[1]).toBeNull();
  });

  it('first finish wins and rankings attach to the record', () => {
    let run = loadRun(DAY, LINEUP);
    run = recordRaw(run, 0, 100);
    run = recordRaw(run, 0, 999);
    expect(run.results[0]?.raw).toBe(100);
    const r = priorRanking({ id: 'wordhunt', prior: { mean: 9000, sd: 5000 }, higherIsBetter: true }, 100);
    run = recordRanking(run, 0, r);
    saveRun(run);
    expect(loadRun(DAY, LINEUP).results[0]?.ranking?.percentile).toBeCloseTo(r.percentile);
  });

  it('detects a complete day', () => {
    let run = loadRun(DAY, LINEUP);
    [0, 1, 2].forEach((i) => (run = recordRaw(run, i, 1)));
    saveRun(run);
    const reloaded = loadRun(DAY, LINEUP);
    expect(isComplete(reloaded)).toBe(true);
    expect(reloaded.index).toBe(3);
  });

  it("discards yesterday's run, corrupt JSON and unknown games", () => {
    let run = loadRun('2026-12-09', LINEUP);
    run = recordRaw(run, 0, 5);
    saveRun(run);
    expect(loadRun(DAY, LINEUP).results[0]).toBeNull();

    mem.set(KEYS.run, '{not json');
    expect(loadRun(DAY, LINEUP).index).toBe(0);

    saveRun({ ...run, day: DAY, lineup: ['nope', 'minigolf', 'archery'] });
    expect(loadRun(DAY, LINEUP, (id) => id !== 'nope').lineup).toEqual(LINEUP);
  });

  it('keeps the frozen lineup of an in-progress run', () => {
    let run = loadRun(DAY, ['wordhunt', 'archery', 'minigolf']);
    run = recordRaw(run, 0, 7);
    saveRun(run);
    expect(loadRun(DAY, LINEUP).lineup).toEqual(['wordhunt', 'archery', 'minigolf']);
  });

  it('survives a throwing localStorage', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    const run = loadRun(DAY, LINEUP);
    expect(run.index).toBe(0);
    expect(() => saveRun(run)).not.toThrow();
  });
});

describe('streak + history', () => {
  it('counts consecutive days and resets after a gap', () => {
    let s = { current: 0, max: 0, lastDay: null as string | null };
    s = bumpStreak(s, '2026-12-08');
    s = bumpStreak(s, '2026-12-09');
    s = bumpStreak(s, '2026-12-09'); // idempotent
    s = bumpStreak(s, '2026-12-10');
    expect(s).toEqual({ current: 3, max: 3, lastDay: '2026-12-10' });
    expect(liveStreak(s, '2026-12-11')).toBe(3); // still alive until today ends
    expect(liveStreak(s, '2026-12-12')).toBe(0);
    s = bumpStreak(s, '2026-12-13');
    expect(s).toEqual({ current: 1, max: 3, lastDay: '2026-12-13' });
  });

  it('keeps only the last 60 days of history', () => {
    let h = {};
    for (let i = 0; i < 70; i++) h = addHistory(h, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), i);
    const days = Object.keys(h).sort();
    expect(days.length).toBe(60);
    expect(days[0]).toBe('2026-01-11');
  });

  it('recordDayComplete persists both', () => {
    const { streak, history } = recordDayComplete(DAY, 81.26);
    expect(streak.current).toBe(1);
    expect(history[DAY]).toBe(81.3);
    expect(JSON.parse(mem.get(KEYS.streak)!).lastDay).toBe(DAY);
  });
});
