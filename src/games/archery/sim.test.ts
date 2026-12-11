import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  AIM_SECS,
  DRAW_SECS,
  MAX_DISTANCE,
  MAX_SCORE,
  MIN_DISTANCE,
  START_MAX,
  START_MIN,
  AIM_GAIN,
  BG_PARALLAX,
  CUT_FLASH_SECS,
  HOLD_SECS,
  RELOAD_IN,
  closeScale,
  dollyEase,
  dollyFraction,
  dollyScale,
  reloadSlide,
  aimElapsed,
  cameraTransforms,
  arrowAnchor,
  chaseOffset,
  shotStage,
  windTier,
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
import { faceFraction, layout, timerCircle } from './render';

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
  it('one set per day; distance is 20-70m in 5m steps and spread evenly; wind is a 0.0-5.0 number with one decimal', () => {
    const counts = new Map<number, number>();
    for (let s = 1; s <= 2200; s++) {
      const day = genConditions(s * 7919);
      expect(day).toHaveLength(1);
      const [e] = day;
      expect(e.distance).toBeGreaterThanOrEqual(MIN_DISTANCE);
      expect(e.distance).toBeLessThanOrEqual(MAX_DISTANCE);
      expect(e.distance % 5).toBe(0);
      counts.set(e.distance, (counts.get(e.distance) ?? 0) + 1);
      expect(e.winds).toHaveLength(3);
      for (const w of e.winds) {
        expect(w.speed).toBeGreaterThanOrEqual(0);
        expect(w.speed).toBeLessThanOrEqual(5);
        expect(Math.abs(w.speed * 10 - Math.round(w.speed * 10))).toBeLessThan(1e-9);
      }
    }
    expect(counts.size).toBe(11); // 20,25,...,70 all occur
    for (const n of counts.values()) {
      expect(n).toBeGreaterThan(120); // ~200 expected each
      expect(n).toBeLessThan(290);
    }
  });
  it('different seeds give different days', () => {
    const ds = new Set<number>();
    for (let s = 1; s <= 60; s++) ds.add(genConditions(s)[0].distance);
    expect(ds.size).toBeGreaterThan(6);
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
  it('flight time stays within 0.6-0.8s', () => {
    for (const d of [25, 30, 50, 75]) {
      expect(flightTime(d)).toBeGreaterThanOrEqual(0.6);
      expect(flightTime(d)).toBeLessThanOrEqual(0.8);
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
    expect(t.x).toBeCloseTo(sw.start.x + (50 * AIM_GAIN) / 100, 10);
    expect(t.y).toBeCloseTo(sw.start.y + (20 * AIM_GAIN) / 100, 10);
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
  it('max score constant is 30 (one set of 3 arrows)', () => expect(MAX_SCORE).toBe(30));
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

describe('dolly camera', () => {
  const w = 390;
  const h = 844;
  const D = 50;
  const L = layout(w, h, D);
  const T = (p: number) => cameraTransforms(p, D, L.R, L.cx, L.cy, L.hy, w, h);
  it('far view (p=0) is the identity for both layers', () => {
    expect(T(0).main).toEqual({ a: 1, e: 0, f: 0 });
    expect(T(0).bg).toEqual({ a: 1, e: 0, f: 0 });
  });
  it('chase cam: impact point slides into the fixed arrow and meets it exactly at p=1', () => {
    const imp = { x: L.cx + 0.6 * L.R, y: L.cy - 0.3 * L.R };
    const A = arrowAnchor(w, h);
    const at = (p: number) => {
      const m = cameraTransforms(p, D, L.R, L.cx, L.cy, L.hy, w, h, imp).main;
      return { x: m.a * imp.x + m.e, y: m.a * imp.y + m.f };
    };
    expect(at(0).x).toBeCloseTo(imp.x, 6);
    expect(at(1).x).toBeCloseTo(A.x, 6);
    expect(at(1).y).toBeCloseTo(A.y, 6);
    let prev = Infinity;
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const q = at(p);
      const d = Math.hypot(q.x - A.x, q.y - A.y);
      expect(d).toBeLessThanOrEqual(prev + 1e-9);
      prev = d;
    }
    expect(chaseOffset(1, 10)).toBe(1);
    expect(chaseOffset(10, 10)).toBe(0);
  });
  it('arrives at the close-up exactly at impact (p=1): face ~85-90% of the width, centred', () => {
    for (const d of [30, 50, 70]) {
      const l = layout(w, h, d);
      const m = cameraTransforms(1, d, l.R, l.cx, l.cy, l.hy, w, h).main;
      const frac = (2 * l.R * m.a) / w;
      expect(frac).toBeGreaterThanOrEqual(0.85);
      expect(frac).toBeLessThanOrEqual(0.9);
      expect(m.a).toBeCloseTo(closeScale(l.R, w, h), 8);
      expect(m.a * l.cx + m.e).toBeCloseTo(w / 2, 6);
    }
  });
  it('perspective: scale = D/(D-travel), grows slowly at first then fast', () => {
    const cs = closeScale(L.R, w, h);
    expect(dollyScale(0, D, cs)).toBe(1);
    expect(dollyScale(1, D, cs)).toBeCloseTo(cs, 10);
    let prev = 1;
    for (let p = 0.05; p <= 1.0001; p += 0.05) {
      const s = dollyScale(p, D, cs);
      expect(s).toBeGreaterThan(prev);
      prev = s;
    }
    const early = dollyScale(0.5, D, cs) - 1;
    const late = cs - dollyScale(0.5, D, cs);
    expect(late).toBeGreaterThan(early * 2);
    expect(dollyEase(0)).toBe(0);
    expect(dollyEase(1)).toBe(1);
  });
  it('background grows much less than the foreground (parallax)', () => {
    for (const p of [0.3, 0.6, 1]) {
      const t = T(p);
      expect(t.bg.a).toBeCloseTo(Math.pow(t.main.a, BG_PARALLAX), 10);
      expect(t.bg.a - 1).toBeLessThan((t.main.a - 1) * 0.3);
    }
  });
  it('dolly fraction runs 0 -> 1 monotonically (used to fade the wind pill)', () => {
    const cs = closeScale(L.R, w, h);
    expect(dollyFraction(0, D, cs)).toBe(0);
    expect(dollyFraction(1, D, cs)).toBeCloseTo(1, 10);
    expect(dollyFraction(0.5, D, cs)).toBeLessThan(0.5);
  });
  it('wide desktops never zoom the face taller than 80% of the screen', () => {
    const l = layout(1483, 812, 30);
    const m = cameraTransforms(1, 30, l.R, l.cx, l.cy, l.hy, 1483, 812).main;
    expect(2 * l.R * m.a).toBeLessThanOrEqual(812 * 0.81);
  });
});

describe('shot stages and reload flourish', () => {
  it('flight -> hold (1.6s) -> done; there is no zoom-out stage', () => {
    const f = flightTime(50);
    const seq: string[] = [];
    for (let t = 0; t < 4; t += 0.01) {
      const st = shotStage(t, f);
      if (seq[seq.length - 1] !== st) seq.push(st);
    }
    expect(seq).toEqual(['flight', 'hold', 'done']);
    expect(shotStage(f - 0.001, f)).toBe('flight');
    expect(shotStage(f + 0.001, f)).toBe('hold');
    expect(shotStage(f + HOLD_SECS - 0.001, f)).toBe('hold');
    expect(shotStage(f + HOLD_SECS, f)).toBe('done');
    expect(HOLD_SECS).toBeCloseTo(1.6, 10);
    expect(CUT_FLASH_SECS).toBeCloseTo(0.12, 10);
  });
  it('reload bow slides in from 0 and stays up while ready', () => {
    expect(reloadSlide(0)).toBe(0);
    expect(reloadSlide(-1)).toBe(0);
    expect(reloadSlide(0.05)).toBeGreaterThan(0);
    expect(reloadSlide(RELOAD_IN)).toBe(1);
    expect(reloadSlide(5)).toBe(1); // stays up until the player pulls back
    for (let u = 0; u < 0.3; u += 0.01) expect(reloadSlide(u + 0.01)).toBeGreaterThanOrEqual(reloadSlide(u));
  });
});

describe('wind colour tiers', () => {
  it('<1.5 light, 1.5-3.0 amber, >=3.0 strong red', () => {
    expect(windTier(0.3)).toBe('low');
    expect(windTier(1.4)).toBe('low');
    expect(windTier(1.5)).toBe('mid');
    expect(windTier(2.9)).toBe('mid');
    expect(windTier(3.0)).toBe('high');
    expect(windTier(5)).toBe('high');
  });
});

describe('far-view layout', () => {
  it('face radius is 7-11% of min(w,h) at every distance and size, shrinking with distance', () => {
    for (const [w, h] of [[360, 640], [390, 760], [430, 900], [800, 600], [1483, 812]])
      for (const d of [25, 30, 35, 50, 70, 75]) {
        const f = layout(w, h, d).R / Math.min(w, h);
        expect(f).toBeGreaterThanOrEqual(0.07 - 1e-9);
        expect(f).toBeLessThanOrEqual(0.11 + 1e-9);
      }
    expect(faceFraction(30)).toBeCloseTo(0.11, 10);
    expect(faceFraction(70)).toBeCloseTo(0.07, 10);
    expect(faceFraction(50)).toBeLessThan(faceFraction(30));
  });
  it('wind pill sits just above the face and on-screen', () => {
    for (const [w, h] of [[360, 640], [1483, 812]])
      for (const d of [30, 70]) {
        const L = layout(w, h, d);
        expect(L.cy - L.R - 52).toBeGreaterThanOrEqual(8);
      }
  });
});

describe('tuning (Monte Carlo over daily seeds: far-view scale, finger error in screen px, start offset, lag, sway, per-shot wind)', () => {
  const W = 390;
  const H = 760;
  type Skill = { sdPx: number; comp: number };
  /** One day's 3 arrows for a simulated human. comp = fraction of the wind correction the player applies. */
  function playDay(seed: number, skill: Skill, rng: () => number) {
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    const e = genConditions(seed)[0];
    const R = layout(W, H, e.distance).R;
    let total = 0;
    for (let a = 0; a < 3; a++) {
      const wind = e.winds[a];
      const sw = e.sway[a];
      const p = perfectAim(e.distance, wind);
      const goal: Vec = { x: p.x * skill.comp, y: p.y * skill.comp };
      const sd = (skill.sdPx * AIM_GAIN) / R;
      const target = { x: goal.x + gauss() * sd, y: goal.y + gauss() * sd };
      const settle = 0.6 + rng() * 0.9;
      let s: SpringState = { x: sw.start.x, y: sw.start.y, vx: 0, vy: 0 };
      const steps = Math.round((RING_AT + settle) * 60);
      for (let k = 0; k < steps; k++) s = springStep(s, target, 1 / 60);
      const held = RING_AT + settle;
      const sway = swayOffset(sw, held, aimElapsed(held));
      total += scoreShot(impactPoint({ x: s.x + sway.x, y: s.y + sway.y }, e.distance, wind)).ring;
    }
    return { total, distance: e.distance };
  }
  function stats(skill: Skill, n = 3000) {
    const rng = mulberry32(7);
    const totals: number[] = [];
    const byDist = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const r = playDay(5000 + i * 13, skill, rng);
      totals.push(r.total);
      byDist.set(r.distance, [...(byDist.get(r.distance) ?? []), r.total]);
    }
    const mean = totals.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    const dist = [...byDist.entries()].sort((a, b) => a[0] - b[0]).map(([d, t]) => [d, t.reduce((a, b) => a + b, 0) / t.length] as const);
    return { mean, sd, dist };
  }
  it('score means order by skill; a strong player averages ~8-9 per arrow (24-27 of 30)', () => {
    const strong = stats({ sdPx: 8, comp: 1 });
    const good = stats({ sdPx: 12, comp: 1 });
    const average = stats({ sdPx: 16, comp: 0.85 });
    const casual = stats({ sdPx: 22, comp: 0.5 });
    expect(strong.mean).toBeGreaterThanOrEqual(24);
    expect(strong.mean).toBeLessThanOrEqual(27);
    expect(strong.mean).toBeGreaterThan(good.mean);
    expect(good.mean).toBeGreaterThan(average.mean);
    expect(average.mean).toBeGreaterThan(casual.mean);
    // typical field: the registry prior should sit between "average" and "good"
    expect(average.mean).toBeGreaterThanOrEqual(17);
    expect(good.mean).toBeLessThanOrEqual(24);
    for (const st of [strong, good, average, casual]) {
      expect(st.sd).toBeGreaterThan(1.5);
      expect(st.sd).toBeLessThan(6.5);
    }
  });
  it('distance spreads difficulty: 20m days score higher than 70m days; naive aim on 65-70m lands ~5-7 per arrow', () => {
    const strong = stats({ sdPx: 8, comp: 1 }, 4000);
    const near = strong.dist.find(([d]) => d === 20)![1] / 3;
    const far = strong.dist.find(([d]) => d === 70)![1] / 3;
    expect(near - far).toBeGreaterThan(0.5);
    const naive = stats({ sdPx: 12, comp: 0 }, 4000);
    for (const d of [65, 70]) {
      const m = naive.dist.find(([dd]) => dd === d)![1] / 3;
      expect(m).toBeGreaterThanOrEqual(5);
      expect(m).toBeLessThanOrEqual(7);
    }
  });
});
