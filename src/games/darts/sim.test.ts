import { describe, expect, it } from 'vitest';
import {
  BAND_HI,
  BAND_LO,
  BOARD_R,
  IDEAL_SPEED,
  SEGMENTS,
  TOTAL_DARTS,
  flickError,
  flickVelocity,
  genSetup,
  isTap,
  resolveThrow,
  scorePoint,
  segmentIndex,
  swayAmp,
  swayOffset,
} from './sim';
import type { Vec } from './sim';

const polar = (r: number, deg: number): Vec => ({ x: r * Math.sin((deg * Math.PI) / 180), y: r * Math.cos((deg * Math.PI) / 180) });

describe('scoring', () => {
  it('bull, outer bull and misses', () => {
    expect(scorePoint({ x: 0, y: 0 }).points).toBe(50);
    expect(scorePoint({ x: 0, y: 0 }).pop).toBe('BULL 50');
    expect(scorePoint(polar(6.35, 100)).points).toBe(50);
    expect(scorePoint(polar(6.5, 100)).points).toBe(25);
    expect(scorePoint(polar(15.9, 200)).points).toBe(25);
    expect(scorePoint(polar(16.5, 0)).points).toBe(20);
    expect(scorePoint(polar(170.5, 0))).toMatchObject({ points: 0, ring: 'miss', pop: 'Miss' });
    expect(scorePoint({ x: 500, y: -300 }).points).toBe(0);
  });
  it('T20, D20 and single 20', () => {
    expect(scorePoint(polar(103, 0))).toMatchObject({ points: 60, ring: 'treble', pop: 'T20 60' });
    expect(scorePoint(polar(166, 0))).toMatchObject({ points: 40, ring: 'double', pop: 'D20 40' });
    expect(scorePoint(polar(60, 0))).toMatchObject({ points: 20, ring: 'single' });
    expect(scorePoint(polar(135, 0))).toMatchObject({ points: 20, ring: 'single' });
  });
  it('ring edges', () => {
    expect(scorePoint(polar(98.9, 0)).ring).toBe('single');
    expect(scorePoint(polar(99.5, 0)).ring).toBe('treble');
    expect(scorePoint(polar(107.5, 0)).ring).toBe('single');
    expect(scorePoint(polar(161.5, 0)).ring).toBe('single');
    expect(scorePoint(polar(162.5, 0)).ring).toBe('double');
    expect(scorePoint(polar(169.5, 0)).ring).toBe('double');
  });
  it('every segment is centred correctly, clockwise from the top', () => {
    SEGMENTS.forEach((n, i) => {
      expect(scorePoint(polar(60, i * 18)).points).toBe(n);
      expect(scorePoint(polar(103, i * 18)).points).toBe(n * 3);
      expect(scorePoint(polar(166, i * 18)).points).toBe(n * 2);
      expect(segmentIndex(polar(60, i * 18 + 8))).toBe(i);
      expect(segmentIndex(polar(60, i * 18 - 8))).toBe(i);
    });
    expect(scorePoint(polar(60, 90)).points).toBe(6); // 3 o'clock
    expect(scorePoint(polar(60, 180)).points).toBe(3); // 6 o'clock
    expect(scorePoint(polar(60, 270)).points).toBe(11); // 9 o'clock
    expect(scorePoint(polar(60, -10)).points).toBe(5); // just left of 20
    expect(scorePoint(polar(60, 10)).points).toBe(1);
  });
  it('board visual radius exceeds scoring radius', () => {
    expect(BOARD_R).toBeGreaterThan(170);
  });
});

describe('seeded setup', () => {
  it('is deterministic per seed and varies between seeds', () => {
    expect(genSetup(123)).toEqual(genSetup(123));
    expect(genSetup(123)).not.toEqual(genSetup(124));
    const s = genSetup(123);
    expect(s.sway).toHaveLength(TOTAL_DARTS);
    expect(s.drift).toHaveLength(3);
  });
  it('drift is small but non-trivial', () => {
    for (let seed = 1; seed < 50; seed++)
      for (const d of genSetup(seed * 77).drift) {
        const m = Math.hypot(d.x, d.y);
        expect(m).toBeGreaterThan(1.9);
        expect(m).toBeLessThan(7.2);
      }
  });
  it('sway is deterministic, smooth, and grows with hold time (noticeably after 6s)', () => {
    const s = genSetup(9).sway[0];
    expect(swayOffset(s, 1.234)).toEqual(swayOffset(s, 1.234));
    expect(genSetup(9).sway[1]).not.toEqual(s);
    const a = swayOffset(s, 2);
    const b = swayOffset(s, 2.016);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1);
    expect(swayAmp(4)).toBeGreaterThan(swayAmp(0));
    expect(swayAmp(9)).toBeGreaterThan(swayAmp(5) * 1.8);
  });
});

describe('flick', () => {
  it('a centred moderate flick with zero sway and draft lands on the reticle', () => {
    const aim = { x: 0, y: 103 };
    const p = resolveThrow(aim, IDEAL_SPEED, 0, { x: 0, y: 0 });
    expect(p).toEqual(aim);
    expect(scorePoint(p).pop).toBe('T20 60');
  });
  it('whole band is free of error; weak drops low, hard goes high', () => {
    expect(flickError(BAND_LO, 0).y).toBe(0);
    expect(flickError(BAND_HI, 0).y).toBe(0);
    expect(flickError(1, 0).y).toBeLessThan(-20);
    expect(flickError(0, 0).y).toBeLessThan(flickError(1, 0).y);
    expect(flickError(8, 0).y).toBeGreaterThan(40);
    expect(flickError(100, 0).y).toBeLessThanOrEqual(90);
  });
  it('same input gives same result', () => {
    const d = genSetup(5).drift[1];
    expect(resolveThrow({ x: 5, y: 20 }, 3, 0.2, d)).toEqual(resolveThrow({ x: 5, y: 20 }, 3, 0.2, d));
  });
  it('velocity from samples; tap detection', () => {
    const v = flickVelocity([
      { x: 100, y: 500, t: 0 },
      { x: 100, y: 470, t: 30 },
      { x: 100, y: 410, t: 60 },
    ]);
    expect(v.y).toBeCloseTo(-1500, 0);
    expect(flickVelocity([{ x: 1, y: 1, t: 0 }])).toEqual({ x: 0, y: 0 });
    expect(isTap(0.05, 0)).toBe(true);
    expect(isTap(1, 0)).toBe(false);
    expect(isTap(0.05, 3)).toBe(false);
  });
});
