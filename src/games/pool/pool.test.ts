import { describe, expect, it } from 'vitest';
import {
  BALL_R, DT, POCKETS, TABLE_H, TABLE_W, VMAX, createWorld, kinetic, settle, shoot, stepWorld,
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

describe('physics', () => {
  it('energy never increases while a single ball rolls out', () => {
    const w = one(50, 100);
    shoot(w, -Math.PI / 2, 0.5);
    let prev = kinetic(w);
    for (let i = 0; i < 4000 && w.moving; i++) {
      stepWorld(w);
      const e = kinetic(w);
      // sliding->rolling can only lose energy; allow float noise
      expect(e).toBeLessThanOrEqual(prev + 1e-6);
      prev = e;
    }
  });
  it('system comes to rest', () => {
    const w = one(50, 150, [{ id: 1, x: 50, y: 60 }]);
    shoot(w, -Math.PI / 2, 1);
    settle(w);
    expect(w.moving).toBe(false);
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
    shoot(w, Math.atan2(-40, -40), 0.7);
    settle(w);
    expect(w.shot.pocketed.some((p) => p.id === 1 && p.pocket === 0)).toBe(true);
  });
  it('captures a ball in a side pocket', () => {
    const w = one(70, 100);
    shoot(w, Math.PI, 0.5);
    settle(w);
    expect(w.shot.pocketed.some((p) => p.id === 0 && p.pocket === 2)).toBe(true);
  });
  it('cushion reflects: angle in ~ angle out and speed drops', () => {
    const w = one(20, 100);
    const a = -0.5; // up and to the right... toward top-right? dy<0
    shoot(w, Math.atan2(Math.sin(a), -Math.cos(a)), 0.4); // heads left-up toward left rail
    const c = w.balls[0];
    let bounced = false;
    let vyBefore = 0;
    let vxBefore = 0;
    for (let i = 0; i < 2000; i++) {
      const vx = c.vx;
      const vy = c.vy;
      stepWorld(w);
      if (c.vx > 0 && vx < 0) {
        bounced = true;
        vxBefore = vx;
        vyBefore = vy;
        break;
      }
    }
    expect(bounced).toBe(true);
    expect(c.vx).toBeGreaterThan(0);
    expect(Math.abs(c.vx)).toBeLessThan(Math.abs(vxBefore));
    // plain (no english) bounce keeps the vertical component sign
    expect(Math.sign(c.vy)).toBe(Math.sign(vyBefore));
  });
  it('head-on collision transfers momentum to the object ball', () => {
    const w = one(50, 150, [{ id: 2, x: 50, y: 100 }]);
    shoot(w, -Math.PI / 2, 0.4);
    let hit = false;
    for (let i = 0; i < 3000 && !hit; i++) {
      stepWorld(w);
      if (w.events.some((e) => e.type === 'ball')) hit = true;
    }
    expect(hit).toBe(true);
    const cue = w.balls[0];
    const obj = w.balls[1];
    expect(Math.abs(obj.vy)).toBeGreaterThan(Math.abs(cue.vy) * 5);
    expect(obj.vy).toBeLessThan(0);
  });
  it('backspin draws the cue ball back after a straight hit, topspin follows', () => {
    const run = (y: number) => {
      const w = one(50, 185, [{ id: 2, x: 50, y: 150 }]);
      shoot(w, -Math.PI / 2, 0.5, { x: 0, y: y });
      settle(w);
      return w.balls[0].y;
    };
    expect(run(-1)).toBeGreaterThan(run(0) + 10);
    expect(run(1)).toBeLessThan(run(0));
  });
  it('english changes the rebound angle off a cushion', () => {
    const run = (x: number) => {
      const w = one(50, 150);
      shoot(w, Math.atan2(-1, 0.5), 0.6, { x, y: 0 });
      const c = w.balls[0];
      for (let i = 0; i < 4000; i++) {
        const vx = c.vx;
        stepWorld(w);
        if (vx > 0 && c.vx < 0) break;
      }
      return Math.atan2(c.vy, c.vx);
    };
    expect(Math.abs(run(1) - run(-1))).toBeGreaterThan(0.1);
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
    const seeds = Array.from({ length: 160 }, (_, i) => i * 104729 + 17);
    const lines: string[] = [];
    for (const sd of [0.4, 1, 2, 3.5]) {
      const r = monteCarlo(seeds, { aimSdDeg: sd, powerSd: 0.12 });
      lines.push(`aimSd=${sd}deg mean=${r.mean.toFixed(2)} sd=${r.sd.toFixed(2)}`);
      expect(r.mean).toBeGreaterThanOrEqual(0);
    }
    console.log('MONTE CARLO\n' + lines.join('\n'));
    const t = botTurn(generateTable(5), mulberry32(5), { aimSdDeg: 0, powerSd: 0 });
    expect(t.phase).toBe('over');
  }, 120000);
});
