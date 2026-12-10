import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  computeDraw,
  dropOffset,
  flightTime,
  genConditions,
  impactPoint,
  MAX_SCORE,
  perfectAim,
  scoreShot,
  swayOffset,
  windOffset,
} from './sim';

describe('conditions', () => {
  it('same seed gives same wind, distances and sway', () => {
    expect(genConditions(123)).toEqual(genConditions(123));
    expect(genConditions(123)).not.toEqual(genConditions(124));
  });
  it('distances increase and wind gets stronger on average across seeds', () => {
    let sum1 = 0;
    let sum3 = 0;
    for (let s = 1; s <= 200; s++) {
      const [a, b, c] = genConditions(s * 7919);
      expect(a.distance).toBeLessThan(b.distance);
      expect(b.distance).toBeLessThan(c.distance);
      expect(c.wind.mph).toBeGreaterThanOrEqual(6);
      expect(c.wind.mph).toBeLessThanOrEqual(10);
      sum1 += a.wind.mph;
      sum3 += c.wind.mph;
    }
    expect(sum3).toBeGreaterThan(sum1);
  });
  it('sway is deterministic and grows with time at full draw', () => {
    const s = genConditions(5)[0].sway[0];
    expect(swayOffset(s, 1.3, 2)).toEqual(swayOffset(s, 1.3, 2));
    const peak = (tFull: number) => {
      let m = 0;
      for (let t = 0; t < 8; t += 0.05) m = Math.max(m, Math.hypot(swayOffset(s, t, tFull).x, swayOffset(s, t, tFull).y));
      return m;
    };
    expect(peak(5)).toBeGreaterThan(peak(0) * 3);
  });
});

describe('scoring', () => {
  it('centre is a 10 and an X', () => {
    expect(scoreShot({ x: 0, y: 0 })).toEqual({ ring: 10, isX: true });
  });
  it('X ring boundary: inside is X, just outside is a non-X 10', () => {
    expect(scoreShot({ x: 0.05, y: 0 })).toEqual({ ring: 10, isX: true });
    expect(scoreShot({ x: 0.051, y: 0 })).toEqual({ ring: 10, isX: false });
  });
  it('ring edges: radius k/10 scores 11-k, just past scores one lower', () => {
    for (let k = 1; k <= 10; k++) {
      const edge = k / 10;
      expect(scoreShot({ x: edge, y: 0 }).ring).toBe(11 - k);
      if (k < 10) expect(scoreShot({ x: 0, y: -(edge + 0.001) }).ring).toBe(10 - k);
    }
  });
  it('outside the face is a miss', () => {
    expect(scoreShot({ x: 1.0001, y: 0 })).toEqual({ ring: 0, isX: false });
    expect(scoreShot({ x: 3, y: 3 }).ring).toBe(0);
  });
  it('max score constant is 90', () => expect(MAX_SCORE).toBe(90));
});

describe('ballistics', () => {
  const ends = genConditions(2024);
  it('perfect compensation scores 10 (X) at any distance/draw/wind', () => {
    for (const e of ends) {
      for (const draw of [0.6, 0.8, 1]) {
        const aim = perfectAim(draw, e.distance, e.wind);
        const hit = impactPoint(aim, draw, e.distance, e.wind);
        expect(scoreShot(hit)).toEqual({ ring: 10, isX: true });
      }
    }
  });
  it('full draw has no drop; weaker draw drops lower, more so when far', () => {
    expect(dropOffset(70, 1).y).toBeCloseTo(0, 10);
    expect(dropOffset(70, 0.7).y).toBeLessThan(dropOffset(30, 0.7).y);
    expect(dropOffset(50, 0.6).y).toBeLessThan(dropOffset(50, 0.9).y);
  });
  it('wind drift scales with strength and distance', () => {
    const w = { mph: 8, angle: 0 };
    expect(windOffset(w, 70).x).toBeGreaterThan(windOffset(w, 30).x);
    expect(windOffset({ mph: 4, angle: 0 }, 70).x).toBeLessThan(windOffset(w, 70).x);
  });
  it('naive centre aim at full draw on a strong-wind 70m end scores lower than compensated aim', () => {
    const wind = { mph: 9, angle: 0.3 };
    const naive = scoreShot(impactPoint({ x: 0, y: 0 }, 1, 70, wind));
    const comp = scoreShot(impactPoint(perfectAim(1, 70, wind), 1, 70, wind));
    expect(naive.ring).toBeLessThan(comp.ring);
    expect(naive.ring).toBeGreaterThanOrEqual(3);
    expect(naive.ring).toBeLessThanOrEqual(7);
  });
  it('flight time stays within 0.6-1.0s', () => {
    for (const d of [25, 30, 50, 75]) for (const dr of [0.6, 1]) {
      const t = flightTime(d, dr);
      expect(t).toBeGreaterThanOrEqual(0.6);
      expect(t).toBeLessThanOrEqual(1.0);
    }
  });
});

describe('tuning (Monte Carlo)', () => {
  function avg(samples: number, errSd: number, compensate: boolean, endIdx = 2) {
    const rng = mulberry32(99);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const e = genConditions(1000 + i)[endIdx];
      const base = compensate ? perfectAim(1, e.distance, e.wind) : { x: 0, y: 0 };
      const sw = swayOffset(e.sway[0], 1 + rng() * 2, rng() * 1.5);
      const aim = { x: base.x + gauss() * errSd + sw.x, y: base.y + gauss() * errSd + sw.y };
      sum += scoreShot(impactPoint(aim, 1, e.distance, e.wind)).ring;
    }
    return sum / samples;
  }
  it('a strong player averages 8-9; naive aim on the windy 70m end lands ~5-7', () => {
    const strong = avg(800, 0.11, true);
    const naive = avg(800, 0.11, false);
    expect(strong).toBeGreaterThanOrEqual(8);
    expect(strong).toBeLessThanOrEqual(9.6);
    expect(naive).toBeGreaterThanOrEqual(4.8);
    expect(naive).toBeLessThanOrEqual(7.2);
  });
});

describe('draw latch', () => {
  it('latches at full draw and holds until the finger rises well above it', () => {
    let s = computeDraw(60, false);
    expect(s).toEqual({ draw: 0.5, latched: false });
    s = computeDraw(125, s.latched);
    expect(s).toEqual({ draw: 1, latched: true });
    s = computeDraw(95, s.latched);
    expect(s).toEqual({ draw: 1, latched: true });
    s = computeDraw(70, s.latched);
    expect(s.latched).toBe(false);
    expect(s.draw).toBeCloseTo(70 / 120, 6);
  });
});
