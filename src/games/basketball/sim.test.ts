import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  BALL_R,
  Game,
  HOOP_Y,
  HOOP_Z,
  RIM_R,
  SPAWN_MIN_GAP,
  SPAWN_X,
  SPAWN_Z0,
  SPAWN_Z1,
  aimFlick,
  collideRing,
  genSpawns,
  launchFromFlick,
  resultDetail,
} from './sim';
import type { Ball } from './sim';

/** Run until the shot resolves and the next ball is ready (or the game ends). */
function settle(g: Game) {
  let guard = 0;
  while ((g.phase === 'flight' || g.phase === 'reset') && guard++ < 2000) g.step(1 / 60);
}
const DEG = Math.PI / 180;

/** Shoot from the game's current spawn with a swipe `off` radians away from the ideal line. */
function shootOff(g: Game, off: number) {
  const f = aimFlick({ x: g.startX, z: g.startZ, s: g.startS }, off);
  expect(g.shoot(f)).toBe(true);
  let rim = 0;
  let guard = 0;
  while (g.phase === 'flight' && guard++ < 2000) rim += g.step(1 / 60).filter((e) => e === 'rim').length;
  return { made: g.made, rim };
}

describe('hoop', () => {
  it('never moves', () => {
    const g = new Game(9);
    for (let i = 0; i < 2000; i++) {
      if (g.canShoot()) g.shoot(aimFlick({ x: g.startX, z: g.startZ, s: g.startS }));
      g.step(1 / 60);
      expect(g.hoop).toEqual({ x: 0, y: HOOP_Y, z: HOOP_Z });
    }
  });
});

describe('spawns', () => {
  it('are deterministic per seed and differ shot to shot', () => {
    expect(genSpawns(123)).toEqual(genSpawns(123));
    expect(genSpawns(123)).not.toEqual(genSpawns(124));
    const sp = genSpawns(123);
    for (let i = 0; i < sp.length; i++) {
      expect(Math.abs(sp[i].x)).toBeLessThanOrEqual(SPAWN_X);
      expect(sp[i].z).toBeGreaterThanOrEqual(SPAWN_Z0);
      expect(sp[i].z).toBeLessThanOrEqual(SPAWN_Z1);
      if (i) expect(Math.hypot(sp[i].x - sp[i - 1].x, (sp[i].z - sp[i - 1].z) * 1.2)).toBeGreaterThanOrEqual(SPAWN_MIN_GAP - 1e-9);
    }
    const xs = sp.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.4);
  });
  it('the game moves to a new spawn after every shot', () => {
    const g = new Game(5);
    const seen: string[] = [];
    for (let k = 0; k < 6; k++) {
      seen.push(`${g.startX.toFixed(3)},${g.startZ.toFixed(3)}`);
      shootOff(g, 0);
      settle(g);
    }
    expect(new Set(seen).size).toBe(6);
  });
});

describe('shots', () => {
  it('a perfectly aimed swipe scores from many different spawns', () => {
    for (const seed of [1, 2, 3, 123]) {
      const g = new Game(seed);
      for (let k = 0; k < 15; k++) {
        const r = shootOff(g, 0);
        expect(r.made).toBe(true);
        settle(g);
      }
      expect(g.baskets).toBe(15);
    }
  });
  it('same swipe gives the same result', () => {
    const run = () => {
      const g = new Game(3);
      shootOff(g, 2 * DEG);
      return [g.made, g.ball.x, g.ball.y, g.ball.z];
    };
    expect(run()).toEqual(run());
  });
  it('power is fixed: swipe speed does not matter', () => {
    const a = launchFromFlick({ vx: 0, vy: -1 })!;
    const b = launchFromFlick({ vx: 0, vy: -4 })!;
    expect(a).toEqual(b);
  });
  it('ignores downward or tiny flicks', () => {
    const g = new Game(1);
    expect(g.shoot({ vx: 0, vy: 2 })).toBe(false);
    expect(g.shoot({ vx: 0, vy: -0.1 })).toBe(false);
  });
  it('clearly off-line swipes miss; slightly off ones sometimes clip the rim', () => {
    let rimShots = 0;
    let swept = 0;
    let wideMade = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      for (let k = 0; k < 12; k++) {
        for (const off of [-9, -5, -3, 3, 5, 9]) {
          const g = new Game(seed);
          for (let j = 0; j < k; j++) {
            shootOff(g, 0);
            settle(g);
          }
          const r = shootOff(g, off * DEG);
          if (Math.abs(off) <= 5) {
            swept++;
            if (r.rim > 0) rimShots++;
          } else if (r.made) wideMade++;
        }
      }
    }
    expect(rimShots / swept).toBeGreaterThan(0.2);
    expect(wideMade).toBe(0);
  });
  it('ball never rests on the rim for long', () => {
    const g = new Game(1);
    const b = g.ball;
    Object.assign(b, { x: 0.38, y: HOOP_Y + BALL_R, z: HOOP_Z, vx: 0, vy: 0, vz: 0 });
    g.phase = 'flight';
    g.started = true;
    for (let i = 0; i < 60 * 3 && !g.resolved; i++) g.step(1 / 60);
    expect(g.resolved).toBe(true);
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
      }
    }
    expect(hits).toBeGreaterThan(300);
  });
});

describe('scoring & clock', () => {
  it('counts baskets and swishes, finishes after time up exactly once', () => {
    const g = new Game(2);
    for (let k = 0; k < 4; k++) {
      shootOff(g, 0);
      settle(g);
    }
    expect(g.baskets).toBe(4);
    expect(g.swishes).toBe(4);
    expect(resultDetail(g).summary).toBe('4 baskets · 4 swishes');
    let done = 0;
    for (let i = 0; i < 60 * 60 && !g.over; i++) {
      if (g.canShoot()) g.shoot({ vx: 0, vy: -1 });
      done += g.step(1 / 60).filter((e) => e === 'done').length;
    }
    expect(g.over).toBe(true);
    expect(done).toBe(1);
  });
  it('lets a shot in flight finish after the buzzer', () => {
    const g = new Game(2);
    g.shoot(aimFlick({ x: g.startX, z: g.startZ, s: g.startS }));
    g.timeLeft = 0.2;
    settle(g);
    expect(g.baskets).toBe(1);
    expect(g.shoot({ vx: 0, vy: -2 })).toBe(false);
  });
});
