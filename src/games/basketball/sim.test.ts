import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  Game,
  HOOP_Y,
  HOOP_Z,
  PERFECT_SPEED,
  RIM_R,
  BALL_R,
  aimFlick,
  collideRing,
  genHoopConfig,
  hoopAfter,
  hoopPose,
  launchFromFlick,
  phaseRate,
  resultDetail,
} from './sim';
import type { Ball, Flick } from './sim';

/** Run until the shot resolves and the next ball is ready (or the game ends). */
function settle(g: Game) {
  let guard = 0;
  while ((g.phase === 'flight' || g.phase === 'reset') && guard++ < 2000) g.step(1 / 60);
}

describe('hoop motion', () => {
  it('is deterministic for a seed and differs across seeds', () => {
    const run = (seed: number) => {
      const g = new Game(seed);
      g.baskets = 12;
      const out: number[] = [];
      for (let i = 0; i < 600; i++) {
        g.step(1 / 60);
        if (i % 60 === 0) out.push(g.hoop.x, g.hoop.z);
      }
      return out;
    };
    expect(run(123)).toEqual(run(123));
    expect(run(123)).not.toEqual(run(124));
    expect(genHoopConfig(5)).toEqual(genHoopConfig(5));
  });
  it('is static before 5 baskets and moves afterwards', () => {
    const g = new Game(9);
    for (let i = 0; i < 300; i++) g.step(1 / 60);
    expect(g.hoop.x).toBeCloseTo(0, 9);
    g.baskets = 5;
    let maxX = 0;
    for (let i = 0; i < 900; i++) {
      g.step(1 / 60);
      maxX = Math.max(maxX, Math.abs(g.hoop.x));
    }
    expect(maxX).toBeGreaterThan(0.4);
    expect(g.hoop.z).toBeCloseTo(HOOP_Z, 5);
    g.baskets = 10;
    for (let i = 0; i < 1200; i++) {
      g.step(1 / 60);
      expect(g.hoop.z).toBe(HOOP_Z);
    }
  });
});

describe('shots', () => {
  it('a perfect straight flick scores a swish with a static hoop', () => {
    const g = new Game(1);
    expect(g.shoot({ vx: 0, vy: -PERFECT_SPEED })).toBe(true);
    settle(g);
    expect(g.baskets).toBe(1);
    expect(g.swishes).toBe(1);
    expect(g.shots).toBe(1);
  });
  it('same flick gives the same result', () => {
    const f: Flick = { vx: 0.1, vy: -1.9 };
    const a = new Game(3);
    const b = new Game(3);
    a.shoot(f);
    b.shoot(f);
    for (let i = 0; i < 40; i++) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.ball).toEqual(b.ball);
  });
  it('flick speed does not matter: a straight flick scores at any speed', () => {
    for (const sp of [0.6, 1.2, 3.2, 9, 40]) {
      const g = new Game(1);
      g.shoot({ vx: 0, vy: -sp });
      settle(g);
      expect(g.baskets).toBe(1);
    }
  });
  it('the flick angle decides it: a clearly angled flick misses', () => {
    for (const deg of [-14, 14]) {
      const a = (deg * Math.PI) / 180;
      const g = new Game(1);
      g.shoot({ vx: 2 * Math.sin(a), vy: -2 * Math.cos(a) });
      settle(g);
      expect(g.baskets).toBe(0);
    }
  });
  it('ignores downward or tiny flicks', () => {
    const g = new Game(1);
    expect(g.shoot({ vx: 0, vy: 2 })).toBe(false);
    expect(g.shoot({ vx: 0, vy: -0.1 })).toBe(false);
    expect(g.phase).toBe('ready');
    expect(launchFromFlick({ vx: 0, vy: -1 })).not.toBeNull();
  });
  it('aimed flicks hit a static off-centre start and a moving hoop', () => {
    const g = new Game(7);
    g.baskets = 12;
    for (let i = 0; i < 400; i++) g.step(1 / 60);
    while (!g.canShoot()) g.step(1 / 60);
    const before = g.baskets;
    // lead the hoop by the flight time (~0.9s)
    const t = hoopAfter(g.cfg, g.ph, g.level, 0.9);
    g.shoot(aimFlick(g.startX, t));
    settle(g);
    expect(g.baskets).toBe(before + 1);
  });
  it('is robust to small human error', () => {
    let made = 0;
    for (const ds of [-0.1, 0, 0.1]) {
      for (const da of [-0.08, 0, 0.08]) {
        const g = new Game(1);
        const f = aimFlick(0, { x: 0, y: HOOP_Y, z: HOOP_Z });
        const sp = Math.hypot(f.vx, f.vy) * (1 + ds);
        const ang = Math.atan2(f.vx, -f.vy) + da;
        g.shoot({ vx: sp * Math.sin(ang), vy: -sp * Math.cos(ang) });
        settle(g);
        made += g.baskets;
      }
    }
    expect(made).toBeGreaterThanOrEqual(7);
  });
});

describe('collisions', () => {
  it('rim collisions never add energy', () => {
    const r = mulberry32(42);
    const hoop = { x: 0, y: HOOP_Y, z: HOOP_Z };
    let hits = 0;
    for (let i = 0; i < 3000; i++) {
      const ang = r() * Math.PI * 2;
      const b: Ball = {
        x: Math.cos(ang) * (RIM_R + (r() - 0.5) * 0.2),
        y: HOOP_Y + (r() - 0.5) * 0.2,
        z: HOOP_Z + Math.sin(ang) * (RIM_R + (r() - 0.5) * 0.2),
        vx: (r() - 0.5) * 12,
        vy: (r() - 0.5) * 12,
        vz: (r() - 0.5) * 12,
      };
      const before = Math.hypot(b.vx, b.vy, b.vz);
      if (collideRing(b, hoop)) {
        hits++;
        expect(Math.hypot(b.vx, b.vy, b.vz)).toBeLessThanOrEqual(before + 1e-9);
        // pushed out of the ring
        const rho = Math.hypot(b.x, b.z - HOOP_Z);
        const d = Math.hypot(rho - RIM_R, b.y - HOOP_Y);
        expect(d).toBeGreaterThanOrEqual(BALL_R - 1e-6);
      }
    }
    expect(hits).toBeGreaterThan(300);
  });
});

describe('scoring & clock', () => {
  it('counts baskets and swishes, finishes after time up', () => {
    const g = new Game(2);
    let made = 0;
    let done = 0;
    for (let k = 0; k < 4; k++) {
      expect(g.shoot(aimFlick(g.startX, g.hoop))).toBe(true);
      settle(g);
      made = g.baskets;
    }
    expect(made).toBe(4);
    expect(g.swishes).toBe(4);
    expect(resultDetail(g).summary).toBe('4 baskets · 4 swishes');
    for (let i = 0; i < 60 * 60 && !g.over; i++) {
      if (g.canShoot()) g.shoot({ vx: 0, vy: -1 }); // misses
      done += g.step(1 / 60).filter((e) => e === 'done').length;
    }
    expect(g.over).toBe(true);
    expect(done).toBe(1);
    expect(g.timeLeft).toBe(0);
  });
  it('lets a shot in flight finish after the buzzer', () => {
    const g = new Game(2);
    g.shoot(aimFlick(0, g.hoop));
    g.timeLeft = 0.2;
    settle(g);
    expect(g.baskets).toBe(1);
    expect(g.shoot({ vx: 0, vy: -2 })).toBe(false);
  });
});

describe('difficulty (bot)', () => {
  const play = (seed: number, sdSpeed: number, sdAng: number, lead: boolean) => {
    const g = new Game(seed);
    const r = mulberry32(seed + 77);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    for (let i = 0; i < 60 * 80 && !g.over; i++) {
      if (g.canShoot()) {
        const tgt = lead ? hoopAfter(g.cfg, g.ph, g.level, 0.9) : g.hoop;
        const f = aimFlick(g.startX, tgt);
        const sp = Math.hypot(f.vx, f.vy) * (1 + gauss() * sdSpeed);
        const ang = Math.atan2(f.vx, -f.vy) + gauss() * sdAng;
        g.shoot({ vx: sp * Math.sin(ang), vy: -sp * Math.cos(ang) });
      }
      g.step(1 / 60);
    }
    return g.baskets;
  };
  it('skill separates bots (good > avg > sloppy)', () => {
    const avg = (sdS: number, sdA: number, lead: boolean) => {
      let t = 0;
      for (let s = 1; s <= 20; s++) t += play(s, sdS, sdA, lead);
      return t / 20;
    };
    const out = {
      good: avg(0.05, 0.05, true),
      avg: avg(0.12, 0.1, true),
      sloppy: avg(0.2, 0.17, false),
    };
    expect(out.good).toBeGreaterThan(out.avg);
    expect(out.avg).toBeGreaterThan(out.sloppy);
    expect(out.sloppy).toBeGreaterThan(3);
    expect(out.good).toBeGreaterThan(out.sloppy);
    expect(phaseRate(genHoopConfig(1), 2).x).toBeGreaterThan(0);
    expect(hoopPose(genHoopConfig(1), { x: 0, z: 0 }, 0).x).toBeCloseTo(0, 9);
  });
});
