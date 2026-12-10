import { describe, expect, it } from 'vitest';
import { HOLES as ALL_HOLES, pickHole, type Hole } from './holes';
import { BALL_R, DT, WALL_R, createWorld, pointInPolygon, settle, shoot, stepWorld, type World } from './physics';
import { MAX_STROKES, resultLabel, scoreLabel } from './scoring';

describe('course selection', () => {
  it('same seed gives same hole', () => {
    for (const seed of [1, 123, 98765, 4294967295]) expect(pickHole(seed).id).toBe(pickHole(seed).id);
  });
  it('different seeds vary and only par 4/5 holes exist', () => {
    const ids = new Set<string>();
    for (let s = 0; s < 80; s++) ids.add(pickHole(s).id);
    expect(ids.size).toBeGreaterThan(5);
    expect(ALL_HOLES.length).toBeGreaterThanOrEqual(10);
    for (const h of ALL_HOLES) expect([4, 5]).toContain(h.par);
    expect(ALL_HOLES.filter((h) => h.par === 4).length).toBeGreaterThanOrEqual(4);
    expect(ALL_HOLES.filter((h) => h.par === 5).length).toBeGreaterThanOrEqual(4);
    expect(new Set(ALL_HOLES.map((h) => h.id)).size).toBe(ALL_HOLES.length);
  });
});

describe('hole data', () => {
  for (const h of ALL_HOLES) {
    it(`${h.id}: tee and cup inside boundary with clearance`, () => {
      expect(pointInPolygon(h.boundary, h.tee.x, h.tee.y)).toBe(true);
      expect(pointInPolygon(h.boundary, h.cup.x, h.cup.y)).toBe(true);
      const w = createWorld(h);
      for (const p of [h.tee, h.cup]) {
        for (const s of w.statics) {
          const abx = s.bx - s.ax;
          const aby = s.by - s.ay;
          const l2 = abx * abx + aby * aby;
          const t = Math.max(0, Math.min(1, ((p.x - s.ax) * abx + (p.y - s.ay) * aby) / l2));
          const d = Math.hypot(p.x - (s.ax + abx * t), p.y - (s.ay + aby * t));
          expect(d).toBeGreaterThan(BALL_R + WALL_R + 2);
        }
      }
    });
  }
});

describe('physics', () => {
  it('max power in every direction never escapes the boundary and comes to rest', () => {
    for (const h of ALL_HOLES) {
      for (let k = 0; k < 24; k++) {
        const w = createWorld(h);
        shoot(w, (k / 24) * Math.PI * 2, 1);
        let steps = 0;
        while (w.moving && !w.sunk && steps < 240 * 30) {
          stepWorld(w);
          steps++;
          expect(pointInPolygon(h.boundary, w.x, w.y)).toBe(true);
        }
        expect(w.escapes).toBe(0);
        expect(w.moving).toBe(false);
        if (!h.slopes.length && !h.mover) expect(steps * DT).toBeLessThan(12);
      }
    }
  });

  it('straight max shot into a wall stays inside', () => {
    const w = createWorld(ALL_HOLES[0]);
    shoot(w, Math.PI / 2, 1);
    for (let i = 0; i < 240 * 6; i++) {
      stepWorld(w);
      expect(w.y).toBeLessThan(640);
    }
  });

  it('ball rests within a few seconds from a medium putt', () => {
    const w = createWorld(ALL_HOLES[0]);
    shoot(w, -Math.PI / 2, 0.5);
    expect(settle(w)).toBeLessThan(6);
    expect(w.moving).toBe(false);
  });

  it('a putt straight at the cup at the right power sinks', () => {
    const h: Hole = { ...ALL_HOLES[0], walls: [], bumpers: [], sand: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], tee: { x: 200, y: 600 }, cup: { x: 200, y: 150 } };
    let sunk = false;
    for (let p = 0.3; p <= 0.95 && !sunk; p += 0.005) {
      const w = createWorld(h);
      shoot(w, -Math.PI / 2, p);
      settle(w);
      sunk = w.sunk;
    }
    expect(sunk).toBe(true);
  });

  it('a very fast ball does not drop in', () => {
    const h = ALL_HOLES[0];
    const w = createWorld(h, { x: h.cup.x, y: h.cup.y + 80 });
    shoot(w, -Math.PI / 2, 1);
    for (let i = 0; i < 240; i++) stepWorld(w);
    expect(w.sunk).toBe(false);
  });

  it('sand stops the ball sooner than grass', () => {
    const h: Hole = { ...ALL_HOLES[0], walls: [], bumpers: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], tee: { x: 200, y: 600 }, sand: [{ x: 150, y: 330, w: 100, h: 100 }] };
    const grass = createWorld({ ...h, sand: [] });
    const sand = createWorld(h);
    shoot(grass, -Math.PI / 2, 0.45);
    shoot(sand, -Math.PI / 2, 0.45);
    settle(grass);
    settle(sand);
    expect(sand.y).toBeGreaterThan(grass.y);
  });

  it('is deterministic', () => {
    const run = () => {
      const w = createWorld(ALL_HOLES[7]);
      shoot(w, -1.3, 0.8);
      settle(w);
      return [w.x, w.y, w.time];
    };
    expect(run()).toEqual(run());
  });
});

describe('scoring labels', () => {
  it('labels', () => {
    expect(scoreLabel(1, 4)).toBe('Hole in one!');
    expect(scoreLabel(3, 4)).toBe('Birdie!');
    expect(scoreLabel(5, 5)).toBe('Par');
    expect(resultLabel(5, 4)).toBe('Bogey');
    expect(MAX_STROKES).toBe(10);
  });
});

/** Crude beam search: can the ball be sunk within 6 strokes from the tee? */
function solve(h: Hole, maxStrokes = MAX_STROKES): { strokes: number; path: string[] } | null {
  type State = { x: number; y: number; time: number; path: string[] };
  let states: State[] = [{ x: h.tee.x, y: h.tee.y, time: 0, path: [] }];
  const ANG = 72;
  const POW = [0.2, 0.32, 0.45, 0.58, 0.7, 0.85, 1];
  for (let stroke = 1; stroke <= maxStrokes; stroke++) {
    const next: (State & { d: number })[] = [];
    for (const s of states) {
      for (let a = 0; a < ANG; a++) {
        for (const p of POW) {
          const w: World = createWorld(h, { x: s.x, y: s.y, time: s.time });
          const ang = (a / ANG) * Math.PI * 2;
          shoot(w, ang, p);
          settle(w, 20);
          const path = [...s.path, `${ang}@${p}`];
          if (w.sunk) return { strokes: stroke, path };
          if (w.escapes === 0) next.push({ x: w.x, y: w.y, time: w.time, path, d: Math.hypot(w.x - h.cup.x, w.y - h.cup.y) });
        }
      }
    }
    next.sort((a, b) => a.d - b.d);
    const chosen: State[] = [];
    for (const c of next) {
      if (chosen.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > 30)) chosen.push(c);
      if (chosen.length >= 6) break;
    }
    states = chosen;
  }
  return null;
}

describe('every hole is completable', () => {
  for (const h of ALL_HOLES) {
    it(`${h.id} (par ${h.par}) needs 2+ strokes and can be sunk within the cap`, () => {
      const r = solve(h);
      expect(r).not.toBeNull();
      console.log(`${h.id} par ${h.par}: sunk in ${r?.strokes}`);
      // replay the scripted shots in one continuous world: must end in the cup
      const w = createWorld(h);
      for (const step of r!.path) {
        const [ang, pow] = step.split('@');
        shoot(w, parseFloat(ang), parseFloat(pow));
        settle(w, 20);
      }
      expect(w.sunk).toBe(true);
      expect(r!.strokes).toBeGreaterThanOrEqual(2);
      expect(r!.strokes).toBeLessThanOrEqual(MAX_STROKES);
    }, 180_000);
  }
});
