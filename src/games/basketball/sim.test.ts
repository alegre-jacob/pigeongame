import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/seed';
import {
  BALL_R,
  Game,
  HOOP_Y,
  HOOP_Z,
  RIM_R,
  MAX_BALLS,
  LINGER_SECS,
  SPAWN_DELAY,
  SPAWN_MIN_GAP,
  SPAWN_X,
  aimFlick,
  collideBalls,
  collideRing,
  genSpawns,
  launchFromFlick,
  resultDetail,
} from './sim';
import type { Ball, FlightBall } from './sim';

const DT = 1 / 60;
const DEG = Math.PI / 180;

/** Step until no ball is still deciding make/miss. */
function settle(g: Game) {
  let guard = 0;
  while (g.live > 0 && guard++ < 2000) g.step(DT);
}
/** Step until a ball is waiting at the spawn. */
function waitReady(g: Game) {
  let guard = 0;
  while (!g.ready && guard++ < 2000) g.step(DT);
}
/** Shoot from the current spawn, `off` radians away from the ideal line. */
function fire(g: Game, off = 0): FlightBall {
  const ok = g.shoot(aimFlick({ x: g.startX, z: g.startZ, s: g.startS }, off));
  expect(ok).toBe(true);
  return g.balls[g.balls.length - 1];
}
/** Fire one shot and play it out; returns whether it scored and how many rim hits it had. */
function shootOff(g: Game, off: number) {
  const f = fire(g, off);
  let rim = 0;
  let guard = 0;
  while (!f.resolved && guard++ < 2000) rim += g.step(DT).filter((e) => e === 'rim').length;
  return { made: f.made, rim };
}
/** Play out a perfect shot, then wait for the next ball. */
function perfect(g: Game) {
  shootOff(g, 0);
  settle(g);
  waitReady(g);
}

describe('hoop', () => {
  it('never moves', () => {
    const g = new Game(9);
    for (let i = 0; i < 2000; i++) {
      if (g.canShoot()) g.shoot(aimFlick({ x: g.startX, z: g.startZ, s: g.startS }));
      g.step(DT);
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
      expect(sp[i].z).toBe(0); // only the horizontal position changes
      if (i) expect(Math.abs(sp[i].x - sp[i - 1].x)).toBeGreaterThanOrEqual(SPAWN_MIN_GAP - 1e-9);
    }
    const xs = sp.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.8);
  });
  it('the game moves to a new spawn after every shot', () => {
    const g = new Game(5);
    const seen: string[] = [];
    for (let k = 0; k < 6; k++) {
      seen.push(`${g.startX.toFixed(3)},${g.startZ.toFixed(3)}`);
      fire(g);
      waitReady(g);
    }
    expect(new Set(seen).size).toBe(6);
  });
});

describe('cadence', () => {
  it('next ball appears a constant delay after release, even while the last one is in flight', () => {
    const g = new Game(1);
    for (let k = 0; k < 5; k++) {
      fire(g, 20 * DEG); // a miss-ish shot; irrelevant to timing
      expect(g.ready).toBeNull();
      expect(g.canShoot()).toBe(false);
      let t = 0;
      while (!g.ready && t < 3) {
        g.step(DT);
        t += DT;
      }
      expect(Math.abs(t - SPAWN_DELAY)).toBeLessThanOrEqual(DT + 1e-9);
      expect(g.live).toBeGreaterThanOrEqual(1);
    }
  });
  it('a waiting ball just waits', () => {
    const g = new Game(1);
    for (let i = 0; i < 300; i++) g.step(DT);
    expect(g.ready).not.toBeNull();
    expect(g.timeLeft).toBe(45); // clock starts on the first shot
  });
  it('two balls in flight at once both resolve and both can score', () => {
    for (const seed of [1, 2, 3, 123]) {
      const g = new Game(seed);
      const a = fire(g);
      waitReady(g);
      expect(a.resolved).toBe(false);
      const b = fire(g);
      expect(g.live).toBe(2);
      settle(g);
      expect(a.made).toBe(true);
      expect(b.made).toBe(true);
      expect(g.baskets).toBe(2);
    }
  });
});

describe('shots', () => {
  it('a perfectly aimed swipe scores from many different spawns', () => {
    for (const seed of [1, 2, 3, 123]) {
      const g = new Game(seed);
      for (let k = 0; k < 15; k++) {
        expect(shootOff(g, 0).made).toBe(true);
        settle(g);
        waitReady(g);
      }
      expect(g.baskets).toBe(15);
    }
  });
  it('same swipe gives the same result', () => {
    const run = () => {
      const g = new Game(3);
      const f = fire(g, 2 * DEG);
      for (let i = 0; i < 30; i++) g.step(DT);
      return [f.made, f.x, f.y, f.z];
    };
    expect(run()).toEqual(run());
  });
  it('power is fixed: swipe speed does not matter', () => {
    expect(launchFromFlick({ vx: 0, vy: -1 })).toEqual(launchFromFlick({ vx: 0, vy: -4 }));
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
          for (let j = 0; j < k; j++) perfect(g);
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
  it('a ball balanced on the rim does not stay there', () => {
    const g = new Game(1);
    const f = fire(g);
    Object.assign(f, { x: 0.38, y: HOOP_Y + BALL_R, z: HOOP_Z, vx: 0, vy: 0, vz: 0 });
    for (let i = 0; i < 60 * 3 && !f.resolved; i++) g.step(DT);
    expect(f.resolved).toBe(true);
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
  it('ball-ball collisions never add energy and separate the balls', () => {
    const r = mulberry32(7);
    const ke = (a: Ball, b: Ball) => a.vx ** 2 + a.vy ** 2 + a.vz ** 2 + b.vx ** 2 + b.vy ** 2 + b.vz ** 2;
    let hits = 0;
    for (let i = 0; i < 2000; i++) {
      const rnd = () => (r() - 0.5) * 2;
      const a: Ball = { x: 0, y: 2, z: 2, vx: rnd() * 8, vy: rnd() * 8, vz: rnd() * 8 };
      const b: Ball = { x: rnd() * 0.25, y: 2 + rnd() * 0.25, z: 2 + rnd() * 0.25, vx: rnd() * 8, vy: rnd() * 8, vz: rnd() * 8 };
      const before = ke(a, b);
      if (collideBalls(a, b)) {
        hits++;
        expect(ke(a, b)).toBeLessThanOrEqual(before + 1e-9);
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThanOrEqual(2 * BALL_R - 1e-9);
      }
    }
    expect(hits).toBeGreaterThan(500);
  });
});

describe('scoring & clock', () => {
  it('counts baskets and swishes, finishes after time up exactly once', () => {
    const g = new Game(2);
    for (let k = 0; k < 4; k++) perfect(g);
    expect(g.baskets).toBe(4);
    expect(g.swishes).toBe(4);
    expect(resultDetail(g).summary).toBe('4 baskets · 4 swishes');
    let done = 0;
    for (let i = 0; i < 60 * 60 && !g.over; i++) {
      if (g.canShoot()) g.shoot({ vx: 0, vy: -1 });
      done += g.step(DT).filter((e) => e === 'done').length;
    }
    expect(g.over).toBe(true);
    expect(done).toBe(1);
  });
  it('time-up with balls in flight counts them, spawns nothing new, and finishes once', () => {
    const g = new Game(2);
    const a = fire(g);
    waitReady(g);
    const b = fire(g);
    g.timeLeft = 0.1;
    const events: string[] = [];
    for (let i = 0; i < 60 * 10 && !g.over; i++) events.push(...g.step(DT));
    expect(a.made && b.made).toBe(true);
    expect(g.baskets).toBe(2);
    expect(g.ready).toBeNull();
    expect(g.shoot({ vx: 0, vy: -2 })).toBe(false);
    expect(events.filter((e) => e === 'done')).toHaveLength(1);
    expect(events.filter((e) => e === 'timeup')).toHaveLength(1);
    expect(events.indexOf('timeup')).toBeGreaterThan(events.lastIndexOf('make'));
  });
});

describe('missed balls', () => {
  it('hit the floor, come to rest or fade within ~3s of resolving, and are then removed', () => {
    const g = new Game(4);
    const f = fire(g, 12 * DEG); // clear miss
    let guard = 0;
    while (!f.resolved && guard++ < 600) g.step(DT);
    expect(f.made).toBe(false);
    let bounced = false;
    for (let i = 0; i < 60 * 3.2; i++) {
      const ev = g.step(DT);
      if (ev.includes('floor')) bounced = true;
    }
    expect(f.y).toBeLessThanOrEqual(BALL_R + 0.02);
    expect(Math.hypot(f.vx, f.vy, f.vz)).toBeLessThan(1.5);
    expect(g.balls.includes(f)).toBe(false);
    expect(LINGER_SECS).toBeLessThanOrEqual(3);
    expect(bounced || f.y <= BALL_R + 0.02).toBe(true);
  });
  it('balls bounce on the floor with restitution (never gain height)', () => {
    const g = new Game(1);
    const f = fire(g, 12 * DEG);
    Object.assign(f, { x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0 });
    let maxAfter = 0;
    let hit = false;
    for (let i = 0; i < 240; i++) {
      g.step(DT);
      if (f.y <= BALL_R + 0.01) hit = true;
      else if (hit) maxAfter = Math.max(maxAfter, f.y);
    }
    expect(hit).toBe(true);
    expect(maxAfter).toBeLessThan(2);
  });
  it('the ball count cap holds', () => {
    const g = new Game(6);
    let peak = 0;
    for (let i = 0; i < 60 * 40; i++) {
      if (g.canShoot()) g.shoot(aimFlick({ x: g.startX, z: g.startZ, s: g.startS }, 15 * DEG));
      g.step(DT);
      peak = Math.max(peak, g.balls.length);
      expect(g.balls.length).toBeLessThanOrEqual(MAX_BALLS);
    }
    expect(peak).toBeGreaterThanOrEqual(4);
    // forcing it: stuff the list with resolved balls and shoot
    const h = new Game(6);
    for (let k = 0; k < 20; k++) {
      h.balls.push({ ...fire(new Game(6)), resolved: true, deadT: 0 });
    }
    h.shoot(aimFlick({ x: h.startX, z: h.startZ, s: h.startS }));
    expect(h.balls.length).toBeLessThanOrEqual(MAX_BALLS);
  });
});
