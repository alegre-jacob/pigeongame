import { describe, it, expect } from 'vitest';
import { mulberry32, gameSeed, dayNumber, todayKey, hashString } from './seed';
import { dailyLineup } from './rotation';
import { percentileOf, priorPercentile, blendedPercentile, overallScore, topLabel } from './rank';
import { GAMES } from '../games/registry';

describe('seed', () => {
  it('is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });
  it('differs per game and day', () => {
    expect(gameSeed('2026-12-10', 'wordhunt')).not.toBe(gameSeed('2026-12-10', 'archery'));
    expect(gameSeed('2026-12-10', 'wordhunt')).not.toBe(gameSeed('2026-12-11', 'wordhunt'));
    expect(hashString('x')).toBe(hashString('x'));
  });
  it('numbers days from the epoch', () => {
    expect(dayNumber('2026-12-01')).toBe(1);
    expect(dayNumber('2026-12-10')).toBe(10);
    expect(todayKey(new Date('2026-12-10T23:59:00Z'))).toBe('2026-12-10');
  });
});

describe('rotation', () => {
  it('always starts with a word game and has 3 distinct ready games', () => {
    for (let d = 1; d <= 60; d++) {
      const day = `2027-01-${String((d % 28) + 1).padStart(2, '0')}`;
      const l = dailyLineup(day);
      expect(l).toHaveLength(3);
      expect(l[0].category).toBe('word');
      expect(l[1].category).toBe('skill');
      expect(l[2].category).toBe('skill');
      expect(new Set(l.map((g) => g.id)).size).toBe(3);
      expect(l.every((g) => g.ready)).toBe(true);
    }
  });
  it('is stable for a given day', () => {
    expect(dailyLineup('2026-12-10').map((g) => g.id)).toEqual(dailyLineup('2026-12-10').map((g) => g.id));
  });
  it('rotates among skill games when more are ready', () => {
    const all = GAMES.map((g) => ({ ...g, ready: true }));
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) dailyLineup(`2027-02-${String(d).padStart(2, '0')}`, all).forEach((g) => seen.add(g.id));
    expect(seen.size).toBe(GAMES.length);
  });
});

describe('rank', () => {
  const others = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  it('higher-is-better percentile', () => {
    expect(percentileOf(10, others, true)).toBe(95);
    expect(percentileOf(0, others, true)).toBe(0);
  });
  it('lower-is-better percentile flips', () => {
    expect(percentileOf(1, others, false)).toBe(95);
    expect(percentileOf(11, others, false)).toBe(0);
  });
  it('prior percentile respects direction', () => {
    expect(priorPercentile(9, { mean: 9, sd: 2 }, false)).toBeCloseTo(50, 0);
    expect(priorPercentile(6, { mean: 9, sd: 2 }, false)).toBeGreaterThan(90);
    expect(priorPercentile(70, { mean: 58, sd: 12 }, true)).toBeGreaterThan(80);
  });
  it('blends toward real data as n grows', () => {
    const prior = { mean: 50, sd: 10 };
    const big = Array.from({ length: 5000 }, (_, i) => i % 100);
    expect(blendedPercentile(50, big, prior, true)).toBeCloseTo(percentileOf(50, big, true), 0);
    expect(blendedPercentile(50, [], prior, true)).toBeCloseTo(50, 1);
  });
  it('overall + labels', () => {
    expect(overallScore([90, 60, 30])).toBe(60);
    expect(topLabel(86.2)).toBe('Top 14%');
    expect(topLabel(100)).toBe('Top 1%');
  });
});

import { overallPercentile, overallCurve, betterThanLabel } from './rank';
describe('overall distribution', () => {
  it('is symmetric with median 50', () => {
    expect(overallPercentile(50)).toBeCloseTo(50, 5);
    expect(overallPercentile(0)).toBe(0);
    expect(overallPercentile(100)).toBe(100);
    expect(overallPercentile(70) + overallPercentile(30)).toBeCloseTo(100, 5);
  });
  it('is tighter than a single game (averaging 3 games)', () => {
    expect(overallPercentile(80)).toBeGreaterThan(80);
    expect(overallPercentile(80)).toBeCloseTo(96.4, 1);
  });
  it('curve peaks in the middle and integrates to ~1', () => {
    const c = overallCurve();
    const peak = c.reduce((a, b) => (b.y > a.y ? b : a));
    expect(peak.x).toBe(50);
    const area = c.reduce((s, p) => s + p.y, 0) * (3 / 100); // dx in Irwin–Hall units
    expect(area).toBeCloseTo(1, 1);
  });
  it('labels', () => {
    expect(betterThanLabel(56.4)).toBe("Better than 56% of today's players");
    expect(betterThanLabel(100)).toBe("Better than 99% of today's players");
  });
});

describe('Pacific puzzle day', () => {
  it('rolls over at midnight Pacific, not UTC', async () => {
    const { todayKey, msToNextReset } = await import('./seed');
    // 2026-12-11 23:30 PST = 2026-12-12 07:30 UTC
    const late = new Date(Date.UTC(2026, 11, 12, 7, 30));
    expect(todayKey(late)).toBe('2026-12-11');
    expect(msToNextReset(late.getTime())).toBe(30 * 60_000);
    // 00:00:01 PST next day
    expect(todayKey(new Date(Date.UTC(2026, 11, 12, 8, 0, 1)))).toBe('2026-12-12');
    // summer (PDT, UTC-7): 2026-07-01 23:00 PDT = 07-02 06:00 UTC
    const summer = new Date(Date.UTC(2026, 6, 2, 6, 0));
    expect(todayKey(summer)).toBe('2026-07-01');
    expect(msToNextReset(summer.getTime())).toBe(60 * 60_000);
    // DST start night (2027-03-14): from 01:00 PST Sunday, next midnight is Monday 00:00 PDT = 22h away
    const dst = new Date(Date.UTC(2027, 2, 14, 9, 0));
    expect(todayKey(dst)).toBe('2027-03-14');
    expect(msToNextReset(dst.getTime())).toBe(22 * 3_600_000);
  });
});
