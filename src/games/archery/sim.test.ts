import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  AIM_SECS,
  DRAW_SECS,
  MAX_SCORE,
  START_MAX,
  START_MIN,
  aimElapsed,
  RING_AT,
  RING_DELAY,
  ringRadius,
  ringVisible,
  aimTarget,
  reticleAlpha,
  reticleSpan,
  RETICLE_FADE,
  drawFrac,
  flightTime,
  genConditions,
  holdState,
  impactPoint,
  perfectAim,
  releaseOutcome,
  scoreShot,
  springStep,
  swayOffset,
  windOffset,
} from './sim';
import type { SpringState, Vec } from './sim';
import { layout, timerCircle } from './render';

describe('conditions', () => {
  it('same seed gives the same distances, per-arrow winds, sway and start offsets', () => {
    expect(genConditions(123)).toEqual(genConditions(123));
    expect(genConditions(123)).not.toEqual(genConditions(124));
  });
  it('every arrow gets its own wind (deterministic per arrow index)', () => {
    let differing = 0;
    let pairs = 0;
    for (let s = 1; s <= 100; s++) {
      for (const e of genConditions(s * 31)) {
        expect(e.winds).toHaveLength(3);
        for (let a = 1; a < 3; a++) {
          pairs++;
          if (e.winds[a].angle !== e.winds[a - 1].angle) differing++;
        }
      }
    }
    expect(differing / pairs).toBeGreaterThan(0.99);
  });
  it('wind is a 0.0-5.0 number with one decimal and rises across ends; distances increase', () => {
    let sum1 = 0;
    let sum3 = 0;
    for (let s = 1; s <= 200; s++) {
      const [a, b, c] = genConditions(s * 7919);
      expect(a.distance).toBeLessThan(b.distance);
      expect(b.distance).toBeLessThan(c.distance);
      for (const w of [...a.winds, ...b.winds, ...c.winds]) {
        expect(w.speed).toBeGreaterThanOrEqual(0);
        expect(w.speed).toBeLessThanOrEqual(5);
        expect(Math.abs(w.speed * 10 - Math.round(w.speed * 10))).toBeLessThan(1e-9);
      }
      sum1 += a.winds[0].speed;
      sum3 += c.winds[0].speed;
    }
    expect(sum3).toBeGreaterThan(sum1 * 1.5);
  });
  it('start offsets are 0.45-0.85 radii away and never in the top 60-degree wedge', () => {
    for (let s = 1; s <= 50; s++)
      for (const e of genConditions(s))
        for (const sw of e.sway) {
          const r = Math.hypot(sw.start.x, sw.start.y);
          expect(r).toBeGreaterThanOrEqual(START_MIN - 1e-9);
          expect(r).toBeLessThanOrEqual(START_MAX + 1e-9);
          const deg = (Math.atan2(sw.start.y, sw.start.x) * 180) / Math.PI;
          expect(deg < 60 - 1e-6 || deg > 120 + 1e-6).toBe(true);
        }
  });
  it('drift is linear in the displayed wind number', () => {
    const a = windOffset({ speed: 1, angle: 0 }, 50).x;
    expect(windOffset({ speed: 3, angle: 0 }, 50).x).toBeCloseTo(3 * a, 10);
  });
});

describe('hold timing', () => {
  it('draw takes DRAW_SECS then the timer runs AIM_SECS and times out (auto-fire)', () => {
    expect(holdState(0)).toBe('drawing');
    expect(holdState(DRAW_SECS - 0.01)).toBe('drawing');
    expect(holdState(DRAW_SECS)).toBe('aiming');
    expect(holdState(RING_AT + AIM_SECS - 0.01)).toBe('aiming');
    expect(holdState(RING_AT + AIM_SECS)).toBe('timeout');
    expect(drawFrac(DRAW_SECS / 2)).toBeCloseTo(0.5, 6);
    expect(aimElapsed(RING_AT)).toBe(0);
    expect(aimElapsed(RING_AT + AIM_SECS / 2)).toBeCloseTo(0.5, 6);
    expect(aimElapsed(99)).toBe(1);
  });
  it('simulated frame loop: auto-fires exactly when the timer reaches 0', () => {
    let held = 0;
    let fired = -1;
    for (let i = 0; i < 1000 && fired < 0; i++) {
      held += 1 / 60;
      if (holdState(held) === 'timeout') fired = held;
    }
    expect(fired).toBeGreaterThanOrEqual(DRAW_SECS + RING_DELAY + AIM_SECS);
    expect(fired).toBeLessThan(DRAW_SECS + RING_DELAY + AIM_SECS + 0.05);
  });
  it('the red ring is not shown before draw + RING_DELAY', () => {
    expect(RING_AT).toBeCloseTo(DRAW_SECS + RING_DELAY, 10);
    expect(ringVisible(0)).toBe(false);
    expect(ringVisible(DRAW_SECS + 0.01)).toBe(false);
    expect(ringVisible(RING_AT - 0.01)).toBe(false);
    expect(ringVisible(RING_AT)).toBe(true);
  });
  it('ring radius hugs the reticle: 30-40px on phones, capped at 45, always > the crosshair half-span', () => {
    expect(ringRadius(115)).toBeGreaterThanOrEqual(28);
    expect(ringRadius(115)).toBeLessThanOrEqual(40);
    expect(ringRadius(500)).toBeLessThanOrEqual(45);
    for (const R of [26, 61, 115, 200, 500]) expect(ringRadius(R)).toBeGreaterThan(reticleSpan(R) / 2);
  });
  it('the ring is centred on the lagged reticle position', () => {
    const L = layout(390, 700, 30);
    const aim = { x: 0.4, y: -0.3 };
    const c = timerCircle(aim, L, 390, 700);
    expect(c.x).toBeCloseTo(L.cx + 0.4 * L.R, 8);
    expect(c.y).toBeCloseTo(L.cy + 0.3 * L.R, 8);
    expect(c.r).toBeLessThanOrEqual(45);
    // clamped on-screen near an edge
    const edge = timerCircle({ x: -1.4, y: 0 }, L, 390, 700);
    expect(edge.x - edge.r).toBeGreaterThanOrEqual(5.99);
  });
  it('releasing before full draw cancels; after full draw fires', () => {
    expect(releaseOutcome(0)).toBe('cancel');
    expect(releaseOutcome(DRAW_SECS - 0.001)).toBe('cancel');
    expect(releaseOutcome(DRAW_SECS)).toBe('fire');
    expect(releaseOutcome(DRAW_SECS + 2)).toBe('fire');
  });
  it('sway is deterministic and ramps up as the timer runs out', () => {
    const s = genConditions(5)[0].sway[0];
    expect(swayOffset(s, 1.3, 0.2)).toEqual(swayOffset(s, 1.3, 0.2));
    const peak = (el: number) => {
      let m = 0;
      for (let t = 0; t < 8; t += 0.05) m = Math.max(m, Math.hypot(swayOffset(s, t, el).x, swayOffset(s, t, el).y));
      return m;
    };
    expect(peak(1)).toBeGreaterThan(peak(0) * 3);
  });
  it('flight time stays within 0.6-1.0s', () => {
    for (const d of [25, 30, 50, 75]) {
      expect(flightTime(d)).toBeGreaterThanOrEqual(0.6);
      expect(flightTime(d)).toBeLessThanOrEqual(1.0);
    }
  });
});

describe('layout', () => {
  it('keeps at least 16px between the wind pill (bottom y=46) and the face top, and the timer ring fits', () => {
    for (const [w, h] of [[360, 640], [390, 700], [1483, 812], [800, 600]])
      for (const d of [25, 30, 50, 70, 75]) {
        const L = layout(w, h, d);
        expect(L.cy - L.R - 46).toBeGreaterThanOrEqual(16);
        expect(L.cy + L.R).toBeLessThan(h);
      }
  });
});

describe('reticle presentation and input', () => {
  const sw = genConditions(5)[0].sway[0];
  it('no reticle before the press; it appears (fades in) once drawing starts', () => {
    expect(reticleAlpha('ready', 0)).toBe(0);
    expect(reticleAlpha('banner', 0)).toBe(0);
    expect(reticleAlpha('flying', 0.5)).toBe(0);
    expect(reticleAlpha('drawing', 0)).toBe(0);
    expect(reticleAlpha('drawing', RETICLE_FADE / 2)).toBeCloseTo(0.5, 6);
    expect(reticleAlpha('drawing', RETICLE_FADE)).toBe(1);
    expect(reticleAlpha('drawing', 3)).toBe(1);
  });
  it('on press the aim target is exactly the seeded per-arrow start offset', () => {
    const press = { x: 200, y: 300 };
    expect(aimTarget(sw.start, press, press, 100)).toEqual(sw.start);
  });
  it('aim input is accepted during the draw (before full draw) relative to the press point', () => {
    const press = { x: 200, y: 300 };
    expect(holdState(0.4)).toBe('drawing');
    const t = aimTarget(sw.start, press, { x: 250, y: 280 }, 100);
    expect(t.x).toBeCloseTo(sw.start.x + 0.5, 10);
    expect(t.y).toBeCloseTo(sw.start.y + 0.2, 10);
  });
  it('crosshair is small: 14..28px total span', () => {
    expect(reticleSpan(115)).toBeCloseTo(21.85, 2);
    expect(reticleSpan(20)).toBe(14);
    expect(reticleSpan(400)).toBe(28);
  });
  it('early release (during the draw, even after aiming) still cancels', () => {
    expect(releaseOutcome(DRAW_SECS * 0.9)).toBe('cancel');
  });
});

describe('spring reticle', () => {
  it('lags, overshoots slightly and settles on the target', () => {
    let s: SpringState = { x: 0, y: 0, vx: 0, vy: 0 };
    const target = { x: 1, y: 0 };
    let maxX = 0;
    for (let i = 0; i < 15; i++) s = springStep(s, target, 1 / 60);
    expect(s.x).toBeLessThan(0.6); // still trailing after 0.25s
    for (let i = 0; i < 600; i++) {
      s = springStep(s, target, 1 / 60);
      maxX = Math.max(maxX, s.x);
    }
    expect(maxX).toBeGreaterThan(1.01);
    expect(maxX).toBeLessThan(1.2);
    expect(s.x).toBeCloseTo(1, 3);
  });
});

describe('scoring', () => {
  it('centre is a 10', () => expect(scoreShot({ x: 0, y: 0 })).toEqual({ ring: 10 }));
  it('ring edges: radius k/10 scores 11-k, just past scores one lower', () => {
    for (let k = 1; k <= 10; k++) {
      expect(scoreShot({ x: k / 10, y: 0 }).ring).toBe(11 - k);
      if (k < 10) expect(scoreShot({ x: 0, y: -(k / 10 + 0.001) }).ring).toBe(10 - k);
    }
  });
  it('outside the face is a miss', () => {
    expect(scoreShot({ x: 1.0001, y: 0 })).toEqual({ ring: 0 });
    expect(scoreShot({ x: 3, y: 3 }).ring).toBe(0);
  });
  it('max score constant is 90', () => expect(MAX_SCORE).toBe(90));
});

describe('ballistics', () => {
  it('perfect compensation scores 10 for every arrow of every end', () => {
    for (const e of genConditions(2024))
      for (const w of e.winds) expect(scoreShot(impactPoint(perfectAim(e.distance, w), e.distance, w)).ring).toBe(10);
  });
  it('naive centre aim on a strong-wind 70m shot scores lower than compensated', () => {
    const wind = { speed: 4.5, angle: 0.3 };
    const naive = scoreShot(impactPoint({ x: 0, y: 0 }, 70, wind)).ring;
    expect(naive).toBeLessThan(10);
    expect(naive).toBeGreaterThanOrEqual(3);
    expect(naive).toBeLessThanOrEqual(7);
  });
});

describe('tuning (Monte Carlo incl. start offset, spring lag, sway, per-shot wind)', () => {
  /** Simulates a human: finger target = intended aim + error; reticle spring + sway; release after a settle time. */
  function avg(samples: number, compensate: boolean, endIdx: number) {
    const rng = mulberry32(99);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const e = genConditions(1000 + i)[endIdx];
      const a = i % 3;
      const wind = e.winds[a];
      const sw = e.sway[a];
      const goal: Vec = compensate ? perfectAim(e.distance, wind) : { x: 0, y: 0 };
      const sd = 0.095 + 0.05 * Math.hypot(sw.start.x, sw.start.y);
      const target = { x: goal.x + gauss() * sd, y: goal.y + gauss() * sd };
      const settle = 0.6 + rng() * 0.9;
      let s: SpringState = { x: sw.start.x, y: sw.start.y, vx: 0, vy: 0 };
      const steps = Math.round((RING_AT + settle) * 60); // spring tracks from the moment of press
      for (let k = 0; k < steps; k++) s = springStep(s, target, 1 / 60);
      const held = RING_AT + settle;
      const sway = swayOffset(sw, held, aimElapsed(held));
      sum += scoreShot(impactPoint({ x: s.x + sway.x, y: s.y + sway.y }, e.distance, wind)).ring;
    }
    return sum / samples;
  }
  it('a compensating player averages 8-9; a naive centre-aimer on the later ends lands ~5-7', () => {
    const strong = [0, 1, 2].map((e) => avg(900, true, e));
    const naive3 = avg(900, false, 2);
    const naive2 = avg(900, false, 1);
    for (const x of strong) {
      expect(x).toBeGreaterThanOrEqual(8);
      expect(x).toBeLessThanOrEqual(9.4);
    }
    expect(naive3).toBeGreaterThanOrEqual(4.8);
    expect(naive3).toBeLessThanOrEqual(7.2);
    expect(naive2).toBeGreaterThan(naive3);
  });
});
