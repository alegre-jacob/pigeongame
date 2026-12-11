import { describe, expect, it } from 'vitest';
import {
  BOARD_R,
  IDEAL_SPEED,
  SEGMENTS,
  TOTAL_DARTS,
  genSetup,
  isThrow,
  landing,
  resolveThrow,
  scorePoint,
  segmentIndex,
  swipeVelocity,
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

const G = { cx: 195, cy: 229, s: 0.915, H: 844 };
const REL = { x: 195, y: 700 };
const swipe = (up: number, tan = 0) => ({ x: tan * up * G.H, y: -up * G.H });

describe('seeded setup', () => {
  it('is deterministic per seed and varies between seeds', () => {
    expect(genSetup(123)).toEqual(genSetup(123));
    expect(genSetup(123)).not.toEqual(genSetup(124));
    const s = genSetup(123);
    expect(s.tilt).toHaveLength(TOTAL_DARTS);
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
});

describe('swipe throw', () => {
  it('straight swipe at ideal speed from under the centre hits the bull', () => {
    const p = landing(REL, swipe(IDEAL_SPEED), G);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(scorePoint(resolveThrow(REL, swipe(IDEAL_SPEED), G, { x: 0, y: 0 })).pop).toBe('BULL 50');
  });
  it('is deterministic', () => {
    const d = genSetup(5).drift[1];
    const v = swipe(3.1, 0.07);
    expect(resolveThrow({ x: 150, y: 640 }, v, G, d)).toEqual(resolveThrow({ x: 150, y: 640 }, v, G, d));
  });
  it('faster lands higher, slower lower, monotonically', () => {
    const ys = [1, 1.8, 2.5, 3.2, 4].map((u) => landing(REL, swipe(u), G).y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThan(ys[i - 1]);
    expect(ys[0]).toBeLessThan(-40);
    expect(ys[4]).toBeGreaterThan(40);
  });
  it('absurd speeds go off the board (Miss) but stay finite', () => {
    const hi = landing(REL, swipe(30), G);
    const lo = landing(REL, swipe(0.4), G);
    expect(Math.hypot(hi.x, hi.y)).toBeLessThanOrEqual(235.001);
    expect(scorePoint(hi).ring).toBe('miss');
    expect(lo.y).toBeLessThan(-100);
    expect(scorePoint(landing(REL, swipe(0.1), G)).points).toBeLessThanOrEqual(3);
  });
  it('swipe angle and release position shift x', () => {
    const right = landing(REL, swipe(IDEAL_SPEED, 0.1), G);
    const left = landing(REL, swipe(IDEAL_SPEED, -0.1), G);
    expect(right.x).toBeGreaterThan(20);
    expect(left.x).toBeLessThan(-20);
    expect(right.x).toBeCloseTo(-left.x, 6);
    // landing_x = release_x + tan * distance to board-centre row
    expect(right.x).toBeCloseTo((0.1 * (REL.y - G.cy)) / G.s, 4);
    expect(landing({ x: 245, y: 700 }, swipe(IDEAL_SPEED), G).x).toBeCloseTo(50 / G.s, 4);
  });
  it('downward or near-zero swipes are not throws', () => {
    expect(isThrow({ x: 0, y: 500 }, G.H)).toBe(false);
    expect(isThrow({ x: 0, y: 0 }, G.H)).toBe(false);
    expect(isThrow(swipe(1), G.H)).toBe(true);
  });
});

describe('swipeVelocity', () => {
  const motion = (t: number) => ({ x: 200 + 0.02 * t, y: 700 - 2.5 * G.H * (t / 1000) });
  const at = (ts: number[]) => ts.map((t) => ({ ...motion(t), t }));
  it('recovers the true velocity', () => {
    const v = swipeVelocity(at([0, 16, 32, 48, 64, 80, 96, 112]));
    expect(v.y).toBeCloseTo(-2.5 * G.H, 3);
    expect(v.x).toBeCloseTo(20, 3);
  });
  it('sparse mouse-style samples match dense samples of the same motion', () => {
    const dense = swipeVelocity(at(Array.from({ length: 15 }, (_, i) => i * 8)));
    const sparse = swipeVelocity(at([0, 55, 112]));
    expect(sparse.x).toBeCloseTo(dense.x, 6);
    expect(sparse.y).toBeCloseTo(dense.y, 6);
    const a = landing(REL, dense, G);
    const b = landing(REL, sparse, G);
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.y).toBeCloseTo(a.y, 6);
  });
  it('a stale last move (>60ms before release) is a slow release', () => {
    const s = [...at([0, 20, 40]), { x: motion(40).x, y: motion(40).y, t: 140 }];
    expect(swipeVelocity(s)).toEqual({ x: 0, y: 0 });
  });
  it('too little data gives zero', () => {
    expect(swipeVelocity([{ x: 1, y: 1, t: 0 }])).toEqual({ x: 0, y: 0 });
  });
});
