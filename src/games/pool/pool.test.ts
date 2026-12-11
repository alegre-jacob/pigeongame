import { describe, expect, it } from 'vitest';
import {
  BALL_R, DT, POCKETS, TABLE_H, TABLE_W, VMAX, createWorld, kinetic, powerToSpeed, settle, shoot, speedToPower, stepWorld,
} from './physics';
import { generateTable, hasMakeableShot, isOwn, type TableLayout } from './table';
import { callPocket, initTurn, maxScore, resolveShot, type ShotReport } from './rules';
import { botTurn, monteCarlo } from './bot';
import { castAim } from './aim';
import { mulberry32 } from '../../core/seed';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

describe('table generation', () => {
  it('is deterministic', () => {
    for (const s of [1, 123, 98765]) expect(generateTable(s)).toEqual(generateTable(s));
  });
  it('respects ball caps, unique numbers, 8 present', () => {
    for (const s of SEEDS) {
      const t = generateTable(s);
      const ids = t.balls.map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(8);
      expect(ids.length).toBeLessThanOrEqual(15);
      expect(t.own.length).toBeGreaterThanOrEqual(1);
      expect(t.own.length).toBeLessThanOrEqual(7);
      expect(t.opp.length).toBeGreaterThanOrEqual(0);
      expect(t.opp.length).toBeLessThanOrEqual(7);
      expect(ids.length).toBe(t.own.length + t.opp.length + 1);
      for (const id of t.own) expect(isOwn(id, t.group)).toBe(true);
      for (const id of t.opp) expect(isOwn(id, t.group)).toBe(false);
      for (const id of ids) expect(id >= 1 && id <= 15).toBe(true);
    }
  });
  it('spreads counts across crowded and sparse days', () => {
    const totals = new Set(SEEDS.map((s) => generateTable(s).balls.length));
    expect(Math.min(...totals)).toBeLessThanOrEqual(4);
    expect(Math.max(...totals)).toBeGreaterThanOrEqual(11);
    const owns = new Set(SEEDS.map((s) => generateTable(s).own.length));
    expect(owns.size).toBe(7);
  });
  it('no overlaps, nothing in pockets, always a makeable shot', () => {
    for (const s of SEEDS) {
      const t: TableLayout = generateTable(s);
      const all = [{ x: t.cue.x, y: t.cue.y }, ...t.balls];
      for (let i = 0; i < all.length; i++) {
        expect(all[i].x).toBeGreaterThan(BALL_R);
        expect(all[i].x).toBeLessThan(TABLE_W - BALL_R);
        expect(all[i].y).toBeGreaterThan(BALL_R);
        expect(all[i].y).toBeLessThan(TABLE_H - BALL_R);
        for (const p of POCKETS) expect(Math.hypot(all[i].x - p.x, all[i].y - p.y)).toBeGreaterThan(p.r + BALL_R);
        for (let j = i + 1; j < all.length; j++) expect(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y)).toBeGreaterThan(2 * BALL_R);
      }
      expect(hasMakeableShot(t)).toBe(true);
    }
  });
});

const one = (x: number, y: number, others: { id: number; x: number; y: number }[] = []) => createWorld({ x, y }, others);
const speedOf = (b: { vx: number; vy: number }) => Math.hypot(b.vx, b.vy);
/** power giving a desired cue speed */
const pw = speedToPower;
/** step until a ball-ball event fires; returns false if none */
function runToHit(w: ReturnType<typeof one>, maxSteps = 20000) {
  for (let i = 0; i < maxSteps; i++) {
    stepWorld(w);
    if (w.events.some((e) => e.type === 'ball')) return true;
  }
  return false;
}
const deg = (r: number) => (r * 180) / Math.PI;
const angleBetween = (ax: number, ay: number, bx: number, by: number) => deg(Math.acos((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))));

describe('physics', () => {
  it('total kinetic energy (translation + rotation) never increases', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = generateTable(seed * 31);
      const w = createWorld(t.cue, t.balls);
      const rng = mulberry32(seed);
      shoot(w, rng() * Math.PI * 2, 0.4 + rng() * 0.6, { x: rng() * 2 - 1, y: rng() * 2 - 1 });
      let prev = kinetic(w);
      for (let i = 0; i < 20000 && w.moving; i++) {
        stepWorld(w);
        const e = kinetic(w);
        expect(e).toBeLessThanOrEqual(prev * (1 + 1e-4) + 1e-6);
        prev = e;
      }
    }
  });
  it('system comes to rest', () => {
    const w = one(50, 150, [{ id: 1, x: 50, y: 60 }]);
    shoot(w, -Math.PI / 2, 1);
    settle(w);
    expect(w.moving).toBe(false);
  });
  it('max speed is strong but controllable (~6 m/s), soft shots are soft, and the curve is near-linear', () => {
    expect(powerToSpeed(1)).toBe(650);
    expect(powerToSpeed(0.05)).toBeLessThan(60);
    // half the pull gives a solid medium shot (no dead low end)
    expect(powerToSpeed(0.5)).toBeGreaterThan(250);
  });
  it('no tunnelling at max power: ball stays on table and hits the ball in its way', () => {
    const w = one(50, 190, [{ id: 3, x: 50, y: 20 }]);
    shoot(w, -Math.PI / 2, 1);
    settle(w);
    expect(w.shot.firstContact).toBe(3);
    for (const b of w.balls) {
      if (b.pocketed) continue;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(TABLE_W);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(TABLE_H);
    }
    expect(VMAX * DT).toBeLessThan(BALL_R / 2);
  });
  it('captures a ball in a corner pocket', () => {
    const w = one(60, 60, [{ id: 1, x: 20, y: 20 }]);
    shoot(w, Math.atan2(-40, -40), pw(300));
    settle(w);
    expect(w.shot.pocketed.some((p) => p.id === 1 && p.pocket === 0)).toBe(true);
  });
  it('captures a ball in a side pocket', () => {
    const w = one(70, 100);
    shoot(w, Math.PI, pw(200));
    settle(w);
    expect(w.shot.pocketed.some((p) => p.id === 0 && p.pocket === 2)).toBe(true);
  });
  it('stun shot: cue ball stops dead, object ball takes the speed', () => {
    const w = one(50, 120, [{ id: 2, x: 50, y: 100 }]);
    shoot(w, -Math.PI / 2, pw(500));
    let vin = 0;
    for (let i = 0; i < 20000; i++) {
      vin = speedOf(w.balls[0]);
      stepWorld(w);
      if (w.events.some((e) => e.type === 'ball')) break;
    }
    expect(speedOf(w.balls[0])).toBeLessThan(0.03 * vin);
    expect(speedOf(w.balls[1])).toBeGreaterThan(0.95 * vin);
  });
  it('stunned cut: balls separate at 90 degrees', () => {
    for (const off of [1.5, 3, 4.5]) {
      const w = one(50, 125, [{ id: 2, x: 50 + off, y: 100 }]);
      shoot(w, -Math.PI / 2, pw(450));
      expect(runToHit(w)).toBe(true);
      const [c, o] = w.balls;
      expect(Math.abs(angleBetween(c.vx, c.vy, o.vx, o.vy) - 90)).toBeLessThan(3);
    }
  });
  it('rolling half-ball hit: cue ball follows the ~30 degree rule', () => {
    const w = one(50, 175, [{ id: 2, x: 53, y: 100 }]);
    shoot(w, -Math.PI / 2, pw(250), { x: 0, y: 2 / 3 }); // natural roll at impact
    expect(runToHit(w)).toBe(true);
    const c = w.balls[0];
    // wait for the slide after the hit to finish, then read the cue ball's heading
    for (let i = 0; i < 4000; i++) {
      stepWorld(w);
      if (Math.hypot(c.vx - BALL_R * c.wy, c.vy + BALL_R * c.wx) < 0.5) break;
    }
    const heading = deg(Math.atan2(Math.abs(c.vx), -c.vy)); // from the original line of travel (up)
    expect(Math.abs(heading - 30)).toBeLessThan(8);
    expect(c.vx).toBeLessThan(0); // deflects to the side opposite the object ball
  });
  it('slide converts to roll within a short distance', () => {
    const w = one(50, 180);
    shoot(w, -Math.PI / 2, pw(300)); // centre hit: pure slide at first
    const c = w.balls[0];
    const y0 = c.y;
    expect(Math.hypot(c.vx - BALL_R * c.wy, c.vy + BALL_R * c.wx)).toBeGreaterThan(100);
    let t = 0;
    while (Math.hypot(c.vx - BALL_R * c.wy, c.vy + BALL_R * c.wx) > 0.5 && t < 2) {
      stepWorld(w);
      t += DT;
    }
    expect(t).toBeLessThan(0.6);
    expect(y0 - c.y).toBeLessThan(150);
    // v = wR after sliding (5/7 of the strike speed)
    expect(speedOf(c)).toBeGreaterThan(0.6 * 300);
    expect(speedOf(c)).toBeLessThan(0.8 * 300);
  });
  it('rolling deceleration is constant (shots die out in a few seconds)', () => {
    const w = one(50, 195);
    shoot(w, -Math.PI / 2, pw(60), { x: 0, y: 2 / 3 });
    const c = w.balls[0];
    const at = (sec: number) => {
      while (w.time < sec) stepWorld(w);
      return speedOf(c);
    };
    const v1 = at(0.2);
    const v2 = at(0.5);
    const v3 = at(0.8);
    const a1 = v1 - v2;
    const a2 = v2 - v3;
    expect(c.y).toBeGreaterThan(5); // still on the table, no rail hit confounding it
    expect(a1).toBeGreaterThan(4); // ~21 u/s^2 over 0.3s
    expect(a1).toBeLessThan(9);
    expect(Math.abs(a1 - a2) / a1).toBeLessThan(0.08);
  });
  it('cushion keeps ~75-80% of the normal speed', () => {
    const w = one(40, 60);
    shoot(w, Math.PI, pw(400), { x: 0, y: 2 / 3 });
    const c = w.balls[0];
    let before = 0;
    for (let i = 0; i < 20000; i++) {
      before = c.vx;
      stepWorld(w);
      if (w.events.some((e) => e.type === 'rail')) break;
    }
    expect(before).toBeLessThan(0);
    const ratio = c.vx / -before;
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(0.8);
  });
  it('rolling along a cushion keeps hugging it without losing speed fast', () => {
    const w = one(3.2, 150);
    shoot(w, -Math.PI / 2 + 0.01, pw(300), { x: 0, y: 2 / 3 });
    const v0 = speedOf(w.balls[0]);
    for (let i = 0; i < 480; i++) stepWorld(w);
    expect(speedOf(w.balls[0])).toBeGreaterThan(0.75 * v0);
  });
  it('head-on collision transfers momentum to the object ball', () => {
    const w = one(50, 150, [{ id: 2, x: 50, y: 100 }]);
    shoot(w, -Math.PI / 2, pw(250));
    expect(runToHit(w)).toBe(true);
    const cue = w.balls[0];
    const obj = w.balls[1];
    expect(Math.abs(obj.vy)).toBeGreaterThan(Math.abs(cue.vy) * 5);
    expect(obj.vy).toBeLessThan(0);
  });
  it('backspin draws the cue ball back after a straight hit, topspin follows', () => {
    const run = (y: number) => {
      const w = one(50, 185, [{ id: 2, x: 50, y: 140 }]);
      shoot(w, -Math.PI / 2, pw(350), { x: 0, y });
      expect(runToHit(w)).toBe(true);
      const t0 = w.time;
      while (w.time - t0 < 0.6) stepWorld(w);
      return w.balls[0].y;
    };
    const stun = run(0);
    expect(run(-1)).toBeGreaterThan(stun + 10);
    expect(run(1)).toBeLessThan(stun - 10);
  });
  it('english changes the rebound angle off a cushion', () => {
    const run = (x: number) => {
      const w = one(50, 150);
      shoot(w, Math.atan2(-1, 0.5), pw(400), { x, y: 0.3 });
      const c = w.balls[0];
      for (let i = 0; i < 20000; i++) {
        const vx = c.vx;
        stepWorld(w);
        if (vx > 0 && c.vx < 0) break;
      }
      return Math.atan2(c.vy, c.vx);
    };
    expect(Math.abs(run(1) - run(-1))).toBeGreaterThan(0.1);
  });
  it('orientation quaternion rolls with the ball and stays normalised', () => {
    const w = one(50, 190);
    shoot(w, -Math.PI / 2, pw(300), { x: 0, y: 2 / 3 });
    const c = w.balls[0];
    const q0 = { qw: c.qw, qx: c.qx, qy: c.qy, qz: c.qz };
    for (let i = 0; i < 480; i++) stepWorld(w);
    expect(Math.hypot(c.qw, c.qx, c.qy, c.qz)).toBeCloseTo(1, 6);
    expect(Math.abs(c.qw * q0.qw + c.qx * q0.qx + c.qy * q0.qy + c.qz * q0.qz)).toBeLessThan(0.99);
  });
  it('aim cast finds ghost ball and object direction', () => {
    const r = castAim(50, 150, -Math.PI / 2, [{ id: 4, x: 50, y: 100 }]);
    expect(r.hitId).toBe(4);
    expect(r.gy).toBeCloseTo(100 + 2 * BALL_R, 3);
    expect(r.oy).toBeCloseTo(-1, 3);
  });
});

const rep = (o: Partial<ShotReport>): ShotReport => ({ firstContact: 1, pocketed: [], cuePocketed: false, ...o });

describe('rules', () => {
  const fresh = () => initTurn('solids', [1, 2]);
  it('continues after legally potting an own ball', () => {
    const r = resolveShot(fresh(), rep({ pocketed: [{ id: 1, pocket: 0 }] }));
    expect(r.continues).toBe(true);
    expect(r.state.potted).toBe(1);
    expect(r.state.remaining).toEqual([2]);
  });
  it('miss ends the turn', () => {
    const r = resolveShot(fresh(), rep({}));
    expect(r.continues).toBe(false);
    expect(r.state.end).toBe('miss');
  });
  it('no contact ends as a miss', () => {
    const r = resolveShot(fresh(), rep({ firstContact: null }));
    expect(r.state.end).toBe('miss');
  });
  it('scratch ends the turn but balls stay down', () => {
    const r = resolveShot(fresh(), rep({ pocketed: [{ id: 1, pocket: 0 }], cuePocketed: true }));
    expect(r.state.end).toBe('scratch');
    expect(r.state.score).toBe(1);
  });
  it('wrong first contact is a foul', () => {
    const r = resolveShot(fresh(), rep({ firstContact: 10, pocketed: [{ id: 1, pocket: 0 }] }));
    expect(r.state.end).toBe('foul');
    expect(r.continues).toBe(false);
  });
  it('hitting the 8 first while own balls remain is a foul', () => {
    const r = resolveShot(fresh(), rep({ firstContact: 8 }));
    expect(r.state.end).toBe('foul');
  });
  it('potting an opponent ball alongside an own ball continues; alone it ends', () => {
    expect(resolveShot(fresh(), rep({ pocketed: [{ id: 1, pocket: 0 }, { id: 9, pocket: 1 }] })).continues).toBe(true);
    expect(resolveShot(fresh(), rep({ pocketed: [{ id: 9, pocket: 1 }] })).continues).toBe(false);
  });
  it('early 8 zeroes the score', () => {
    const s1 = resolveShot(fresh(), rep({ pocketed: [{ id: 1, pocket: 0 }] })).state;
    const r = resolveShot(s1, rep({ firstContact: 2, pocketed: [{ id: 8, pocket: 3 }] }));
    expect(r.state.end).toBe('early8');
    expect(r.state.score).toBe(0);
  });
  it('clearing own balls moves to the 8 phase and requires a call', () => {
    const s = resolveShot(initTurn('solids', [1]), rep({ pocketed: [{ id: 1, pocket: 0 }] }));
    expect(s.state.phase).toBe('eight');
    expect(s.message).toBe('Call your pocket');
    const called = callPocket(s.state, 4);
    const win = resolveShot(called, rep({ firstContact: 8, pocketed: [{ id: 8, pocket: 4 }] }));
    expect(win.state.end).toBe('cleared');
    expect(win.state.score).toBe(2);
    expect(win.state.score).toBe(maxScore(1));
  });
  it('8 in the wrong pocket or on a scratch loses only the bonus', () => {
    const base = callPocket(resolveShot(initTurn('solids', [1, 2]), rep({ pocketed: [{ id: 1, pocket: 0 }, { id: 2, pocket: 1 }] })).state, 4);
    const wrong = resolveShot(base, rep({ firstContact: 8, pocketed: [{ id: 8, pocket: 5 }] }));
    expect(wrong.state.end).toBe('wrong8');
    expect(wrong.state.score).toBe(2);
    const scr = resolveShot(base, rep({ firstContact: 8, pocketed: [{ id: 8, pocket: 4 }], cuePocketed: true }));
    expect(scr.state.end).toBe('scratch');
    expect(scr.state.score).toBe(2);
    const miss = resolveShot(base, rep({ firstContact: 8 }));
    expect(miss.continues).toBe(false);
    expect(miss.state.score).toBe(2);
    const foul = resolveShot(base, rep({ firstContact: 9, pocketed: [{ id: 8, pocket: 4 }] }));
    expect(foul.state.score).toBe(2);
  });
  it('max score is own count + 1', () => {
    expect(maxScore(7)).toBe(8);
  });
});

describe('bot monte carlo', () => {
  it('plays turns and reports a score distribution', () => {
    const seeds = Array.from({ length: 100 }, (_, i) => i * 104729 + 17);
    const lines: string[] = [];
    for (const sd of [0.4, 1, 2.5]) {
      const r = monteCarlo(seeds, { aimSdDeg: sd, powerSd: 0.12 });
      lines.push(`aimSd=${sd}deg mean=${r.mean.toFixed(2)} sd=${r.sd.toFixed(2)}`);
      expect(r.mean).toBeGreaterThanOrEqual(0);
    }
    console.log('MONTE CARLO\n' + lines.join('\n'));
    const t = botTurn(generateTable(5), mulberry32(5), { aimSdDeg: 0, powerSd: 0 });
    expect(t.phase).toBe('over');
  }, 120000);
});
