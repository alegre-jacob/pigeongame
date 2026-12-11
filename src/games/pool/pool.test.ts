import { describe, expect, it } from 'vitest';
import {
  BALL_R, CUSHIONS, DT, POCKETS, TABLE_H, TABLE_W, VMAX, createWorld, guard, kinetic, powerToSpeed, settle, shoot, speedToPower, stepWorld,
} from './physics';
import { generateTable, hasMakeableShot, isOwn, type TableLayout } from './table';
import { callPocket, initTurn, isLegalFirstContact, maxScore, resolveShot, type ShotReport } from './rules';
import { BAND_SIN, bandCoverage } from './render';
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
  it('rolling half-ball hit: the cue ball deflects away from the object ball and follow-through curves it forward', () => {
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
    // the 30 degree rule with the (energy-limited) deliberate follow: between the 30 and ~50 degree lines
    expect(heading).toBeGreaterThan(22);
    expect(heading).toBeLessThan(52);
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
    const w = one(3.2, 185);
    shoot(w, -Math.PI / 2 + 0.01, pw(250), { x: 0, y: 2 / 3 });
    const v0 = speedOf(w.balls[0]);
    for (let i = 0; i < 300; i++) stepWorld(w);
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


const segDistT = (px: number, py: number, s: { ax: number; ay: number; bx: number; by: number }) => {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const u = Math.max(0, Math.min(1, ((px - s.ax) * dx + (py - s.ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (s.ax + u * dx), py - (s.ay + u * dy));
};

describe('boundary geometry', () => {
  it('classic layout: round corner holes just outside the felt corner, side holes on the rail line', () => {
    for (const p of POCKETS) {
      const gap = Math.hypot(p.tips[0][0] - p.tips[1][0], p.tips[0][1] - p.tips[1][1]) / (2 * BALL_R);
      expect(gap).toBeGreaterThan(1.7);
      expect(gap).toBeLessThan(2.4);
      if (p.corner) {
        expect(p.r / BALL_R).toBeGreaterThan(1.8);
        expect(p.r / BALL_R).toBeLessThan(2.1);
        const out = Math.hypot(p.x - (p.x < 50 ? 0 : TABLE_W), p.y - (p.y < 100 ? 0 : TABLE_H)) / BALL_R;
        expect(out).toBeGreaterThan(0.3);
        expect(out).toBeLessThan(0.5);
      } else {
        expect(p.r / BALL_R).toBeGreaterThan(1.6);
        expect(p.r / BALL_R).toBeLessThan(1.9);
        expect(Math.abs(p.x - (p.x < 50 ? 0 : TABLE_W))).toBeLessThan(BALL_R * 0.5);
      }
      // the angled cuts end exactly on the hole circle
      for (const tip of p.tips) expect(Math.hypot(tip[0] - p.x, tip[1] - p.y)).toBeLessThanOrEqual(p.r + 1e-6);
    }
  });
  it('every rail reflects to the correct side at many angles (steep to near-parallel)', () => {
    const rails = [
      { x: 8, y: 50, nx: -1, ny: 0, tx: 0, ty: 1 },
      { x: TABLE_W - 8, y: 50, nx: 1, ny: 0, tx: 0, ty: 1 },
      { x: 50, y: 8, nx: 0, ny: -1, tx: 1, ty: 0 },
      { x: 50, y: TABLE_H - 8, nx: 0, ny: 1, tx: 1, ty: 0 },
    ];
    for (const r of rails) {
      for (let deg = -80; deg <= 80; deg += 4) {
        for (const spin of [-1, 0, 1]) {
          const a = (deg * Math.PI) / 180;
          const w = one(r.x, r.y);
          const c = w.balls[0];
          const dirx = r.nx * Math.cos(a) + r.tx * Math.sin(a);
          const diry = r.ny * Math.cos(a) + r.ty * Math.sin(a);
          shoot(w, Math.atan2(diry, dirx), pw(260), { x: spin, y: 0.2 });
          let bounced = false;
          let after = 0;
          for (let i = 0; i < 2400; i++) {
            stepWorld(w);
            if (c.pocketed) break;
            // never outside the felt rectangle (centre), never through the cushion
            expect(c.x).toBeGreaterThanOrEqual(BALL_R - 1e-6);
            expect(c.x).toBeLessThanOrEqual(TABLE_W - BALL_R + 1e-6);
            expect(c.y).toBeGreaterThanOrEqual(BALL_R - 1e-6);
            expect(c.y).toBeLessThanOrEqual(TABLE_H - BALL_R + 1e-6);
            if (!bounced && w.events.some((e) => e.type === 'rail')) {
              bounced = true;
              // outgoing normal velocity points back into the table
              expect(c.vx * -r.nx + c.vy * -r.ny).toBeGreaterThan(0);
            }
            w.events.length = 0;
            if (bounced && ++after > 60) break;
          }
          expect(bounced).toBe(true);
        }
      }
    }
  });
  it('fuzz: 2000 random shots with spin never escape, never drop without being over a hole, never gain energy', () => {
    const rng = mulberry32(777);
    guard.clamps = 0;
    for (let n = 0; n < 2000; n++) {
      const pos = () => ({ x: BALL_R + 1 + rng() * (TABLE_W - 2 * BALL_R - 2), y: BALL_R + 1 + rng() * (TABLE_H - 2 * BALL_R - 2) });
      const placed: { x: number; y: number }[] = [];
      const free = () => {
        for (let k = 0; k < 50; k++) {
          const p = pos();
          if (CUSHIONS.some((s) => segDistT(p.x, p.y, s) < BALL_R + 0.5)) continue;
          if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 2 * BALL_R + 0.5)) continue;
          placed.push(p);
          return p;
        }
        return { x: 50, y: 100 };
      };
      const cue = free();
      const others = [1, 9, 8].map((id) => ({ id, ...free() }));
      const w = createWorld(cue, others);
      shoot(w, rng() * Math.PI * 2, 0.1 + rng() * 0.9, { x: rng() * 2 - 1, y: rng() * 2 - 1 });
      let prev = kinetic(w);
      for (let i = 0; i < 3500 && w.moving; i++) {
        stepWorld(w);
        const e = kinetic(w);
        if (e > prev * (1 + 1e-4) + 1e-6) throw new Error('energy gain at shot ' + n + ' step ' + i + ' ' + prev + '->' + e + ' ' + JSON.stringify(w.balls.map((b) => [b.id, +b.x.toFixed(2), +b.y.toFixed(2), +b.vx.toFixed(1), +b.vy.toFixed(1), +b.wx.toFixed(1), +b.wy.toFixed(1), +b.wz.toFixed(1), b.pocketed])) + JSON.stringify(w.events));
        prev = e;
        for (const ev of w.events) {
          if (ev.type === 'pocket') {
            const p = POCKETS[ev.pocket];
            if (Math.hypot(ev.x - p.x, ev.y - p.y) >= p.r) throw new Error('dropped while not over the hole');
          }
        }
        w.events.length = 0;
        if (i % 64 === 0) {
          for (const b of w.balls) {
            if (b.pocketed) continue;
            expect(b.x).toBeGreaterThan(-12);
            expect(b.x).toBeLessThan(TABLE_W + 12);
            expect(b.y).toBeGreaterThan(-12);
            expect(b.y).toBeLessThan(TABLE_H + 12);
            for (const s of CUSHIONS) if (segDistT(b.x, b.y, s) < BALL_R - 0.05) throw new Error('ball inside a cushion at shot ' + n);
          }
        }
      }
    }
    expect(guard.clamps).toBe(0);
  }, 120000);
  it('a ball rolled straight into the middle of each pocket drops', () => {
    for (let i = 0; i < POCKETS.length; i++) {
      const p = POCKETS[i];
      const w = one(p.mx - p.ax * 28, p.my - p.ay * 28);
      shoot(w, Math.atan2(p.ay, p.ax) + Math.PI * 0, pw(200), { x: 0, y: 2 / 3 });
      settle(w);
      expect(w.shot.pocketed).toEqual([{ id: 0, pocket: i }]);
    }
  });
  it('a ball rolled along the rail into a corner drops or rattles with no teleport', () => {
    for (const [x0, y0, ang] of [[3.2, 60, -Math.PI / 2], [60, 3.2, Math.PI], [TABLE_W - 3.2, TABLE_H - 60, Math.PI / 2], [TABLE_W - 60, TABLE_H - 3.2, 0]] as [number, number, number][]) {
      const w = one(x0, y0);
      shoot(w, ang, pw(220), { x: 0, y: 2 / 3 });
      const c = w.balls[0];
      let px = c.x;
      let py = c.y;
      for (let i = 0; i < 20000 && w.moving; i++) {
        stepWorld(w);
        if (c.pocketed) break;
        expect(Math.hypot(c.x - px, c.y - py)).toBeLessThan(1.5); // no teleporting
        px = c.x;
        py = c.y;
      }
      expect(c.pocketed || !w.moving).toBe(true);
    }
  });
  it('no gravity: balls resting on the felt next to a mouth, or rolling past a side hole off the rail, stay up', () => {
    const w = one(3.4, 12, [{ id: 1, x: 12, y: 3.4 }, { id: 2, x: 3.4, y: 96 }]);
    for (let i = 0; i < 960; i++) stepWorld(w);
    expect(w.shot.pocketed.length).toBe(0);
    const w2 = one(8, 140);
    shoot(w2, -Math.PI / 2, pw(160), { x: 0, y: 2 / 3 });
    for (let i = 0; i < 520 && w2.moving; i++) stepWorld(w2); // past the side mouth, short of the corner
    expect(w2.balls[0].pocketed).toBe(false);
    expect(w2.balls[0].y).toBeLessThan(110);
  });
  it('a ball that only grazes a jaw tip rattles off instead of dropping', () => {
    const p = POCKETS[0];
    const tip = p.tips[1]; // top-rail side jaw tip
    // aim the ball's centre 1.5 units outside the tip so it clips the jaw
    const w = one(tip[0] + 22, tip[1] + 24);
    shoot(w, Math.atan2(tip[1] + 1.5 - (tip[1] + 24), tip[0] + 1.5 - (tip[0] + 22)), pw(200));
    for (let i = 0; i < 700; i++) stepWorld(w);
    expect(w.balls[0].x).toBeGreaterThan(-12);
  });
});

describe('no surprise speed-ups', () => {
  it('with centre spin the cue ball never speeds up after a collision (cut shots at many angles)', () => {
    for (const off of [0, 0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 4.8, 5.4]) {
      for (const [dist, sp] of [[20, 250], [60, 450], [90, 700]] as [number, number][]) {
        const w = one(50, 100 + dist, [{ id: 3, x: 50 + off, y: 100 }]);
        shoot(w, -Math.PI / 2, pw(sp), { x: 0, y: 0 });
        expect(runToHit(w)).toBe(true);
        const c = w.balls[0];
        let prev = speedOf(c);
        for (let i = 0; i < 2000; i++) {
          w.events.length = 0;
          stepWorld(w);
          if (w.events.some((e) => e.type === 'ball' || e.type === 'rail' || e.type === 'pocket') || c.pocketed) break;
          const s = speedOf(c);
          expect(s).toBeLessThanOrEqual(prev + 1e-6);
          prev = s;
        }
      }
    }
  });
  it('with no spin the ball never speeds up after a rail bounce', () => {
    for (const deg of [0, 20, 40, 60, 75]) {
      for (const sp of [200, 500]) {
        const a = (deg * Math.PI) / 180;
        const w = one(30, 60);
        shoot(w, Math.PI - a, pw(sp), { x: 0, y: 0 });
        const c = w.balls[0];
        for (let i = 0; i < 20000 && !w.events.some((e) => e.type === 'rail'); i++) stepWorld(w);
        let prev = speedOf(c);
        for (let i = 0; i < 1500; i++) {
          w.events.length = 0;
          stepWorld(w);
          if (w.events.length || c.pocketed) break;
          const s = speedOf(c);
          expect(s).toBeLessThanOrEqual(prev + 1e-6);
          prev = s;
        }
      }
    }
  });
  it('follow and draw still act after the first collision', () => {
    const run = (y: number) => {
      const w = one(50, 185, [{ id: 2, x: 50, y: 150 }]);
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
});

describe('X ghost ball (illegal first contact)', () => {
  it('own ball is legal, opponent and early 8 are not', () => {
    const s = initTurn('solids', [1, 2]);
    expect(isLegalFirstContact(s, 1)).toBe(true);
    expect(isLegalFirstContact(s, 10)).toBe(false);
    expect(isLegalFirstContact(s, 8)).toBe(false);
  });
  it('only the 8 is legal once the group is cleared', () => {
    const s = resolveShot(initTurn('stripes', [9]), { firstContact: 9, pocketed: [{ id: 9, pocket: 0 }], cuePocketed: false }).state;
    expect(isLegalFirstContact(s, 8)).toBe(true);
    expect(isLegalFirstContact(s, 3)).toBe(false);
  });
});

describe('stripe band rendering', () => {
  it('the band covers more than 25% of the visible disc from any orientation', () => {
    const rng = mulberry32(9);
    expect(BAND_SIN).toBeCloseTo(Math.sin((33 * Math.PI) / 180), 6);
    let min = 1;
    for (let k = 0; k < 600; k++) {
      // uniform random unit quaternion
      const u1 = rng();
      const u2 = rng() * 2 * Math.PI;
      const u3 = rng() * 2 * Math.PI;
      const q = { qw: Math.sqrt(1 - u1) * Math.sin(u2), qx: Math.sqrt(1 - u1) * Math.cos(u2), qy: Math.sqrt(u1) * Math.sin(u3), qz: Math.sqrt(u1) * Math.cos(u3) };
      min = Math.min(min, bandCoverage(q));
    }
    expect(min).toBeGreaterThan(0.25);
    // worst case is a cap pointing at the viewer: a ring still shows
    expect(bandCoverage({ qw: 1, qx: 0, qy: 0, qz: 0 })).toBeGreaterThan(0.25);
    const rolled = { qw: Math.SQRT1_2, qx: Math.SQRT1_2, qy: 0, qz: 0 }; // axis rolled 90deg
    expect(bandCoverage(rolled)).toBeGreaterThan(0.25);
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
