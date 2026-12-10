import { describe, expect, it } from 'vitest';
import { HOLES as ALL_HOLES, pickHole, type Hole } from './holes';
import { BALL_R, DT, MAX_BALL_SPEED, MAX_SPEED, createWorld, pointInPolygon, settle, shoot, stepWorld, type World } from './physics';
import { PAD, courseBox, scaleRange, stepCam, targetCam } from './camera';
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
        for (const gr of h.gears) expect(Math.hypot(p.x - gr.x, p.y - gr.y)).toBeGreaterThan(gr.r + BALL_R + 2);
        for (const b of h.bumpers) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(b.r + BALL_R + 2);
        for (const sl of h.sand) expect(p.x >= sl.x && p.x <= sl.x + sl.w && p.y >= sl.y && p.y <= sl.y + sl.h).toBe(false);
        for (const s of w.statics) {
          const abx = s.bx - s.ax;
          const aby = s.by - s.ay;
          const l2 = abx * abx + aby * aby;
          const t = Math.max(0, Math.min(1, ((p.x - s.ax) * abx + (p.y - s.ay) * aby) / l2));
          const d = Math.hypot(p.x - (s.ax + abx * t), p.y - (s.ay + aby * t));
          expect(d).toBeGreaterThan(BALL_R + s.rad + 2);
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
    const h: Hole = { ...ALL_HOLES[0], walls: [], solids: [], gears: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], tee: { x: 200, y: 600 }, cup: { x: 200, y: 150 } };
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

  it('the cup is forgiving: a firm putt straight over it still drops', () => {
    const h: Hole = { ...ALL_HOLES[0], walls: [], solids: [], gears: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], cup: { x: 200, y: 150 } };
    const w = createWorld(h, { x: 200, y: 230 });
    w.vx = 0; w.vy = -300; w.moving = true; // well above the old 170 capture speed
    settle(w);
    expect(w.sunk).toBe(true);
  });

  it('the cup pulls in a slow near-miss', () => {
    const h: Hole = { ...ALL_HOLES[0], walls: [], solids: [], gears: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], cup: { x: 200, y: 150 } };
    const w = createWorld(h, { x: 214, y: 200 }); // offset 14 > CUP_R sideways
    w.vx = 0; w.vy = -80; w.moving = true;
    settle(w);
    expect(w.sunk).toBe(true);
  });

  it('dash pads give a noticeable but bounded boost, and push back a slow ball', () => {
    const bound = [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }];
    const base: Hole = { ...ALL_HOLES[0], walls: [], solids: [], gears: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined, boundary: bound, cup: { x: 1000, y: 1000 } };
    const padded: Hole = { ...base, slopes: [{ x: 150, y: 400, w: 100, h: 90, ax: 0, ay: -80 }] };
    // speed on leaving the pad (y < 400) for a moderate-speed ball starting below it
    const exitSpeed = (h: Hole, power: number) => {
      const w = createWorld(h, { x: 200, y: 520 });
      shoot(w, -Math.PI / 2, power);
      let peak = 0;
      while (w.moving && w.y > 400) {
        stepWorld(w);
        peak = Math.max(peak, Math.hypot(w.vx, w.vy));
      }
      return { v: Math.hypot(w.vx, w.vy), peak };
    };
    for (const power of [0.2, 0.3]) {
      const a = exitSpeed(base, power);
      const b = exitSpeed(padded, power);
      const boost = b.v - a.v;
      expect(boost).toBeGreaterThan(40);
      expect(boost).toBeLessThan(250);
      expect(b.peak).toBeLessThan(MAX_SPEED * 0.6);
    }
    // a pad alone (ball starting nearly still on it) never approaches max speed
    const slow = createWorld(padded, { x: 200, y: 480 });
    shoot(slow, -Math.PI / 2, 0.05);
    let peak = 0;
    while (slow.moving && slow.y > 400) {
      stepWorld(slow);
      peak = Math.max(peak, Math.hypot(slow.vx, slow.vy));
    }
    expect(peak).toBeLessThan(MAX_SPEED * 0.5);
    // slow ball rolling against the pad direction is pushed back
    const against: Hole = { ...base, slopes: [{ x: 150, y: 400, w: 100, h: 90, ax: 0, ay: 80 }] };
    const c = createWorld(against, { x: 200, y: 560 });
    shoot(c, -Math.PI / 2, 0.12);
    settle(c);
    expect(c.y).toBeGreaterThan(400 + 90 - 1);
  });

  it('sand stops the ball sooner than grass', () => {
    const h: Hole = { ...ALL_HOLES[0], walls: [], solids: [], gears: [], blocks: [], bumpers: [], slopes: [], mover: undefined, boundary: [{ x: 150, y: 50 }, { x: 250, y: 50 }, { x: 250, y: 650 }, { x: 150, y: 650 }], tee: { x: 200, y: 600 }, sand: [{ x: 150, y: 330, w: 100, h: 100 }] };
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

describe('diagonal edges', () => {
  const diag: Hole = {
    ...ALL_HOLES[0],
    walls: [], solids: [], gears: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined,
    // 45 degree wall from (100,300) to (300,100) closes the top-right of a triangle
    boundary: [{ x: 100, y: 100 }, { x: 100, y: 300 }, { x: 300, y: 100 }],
    tee: { x: 130, y: 130 },
    cup: { x: 110, y: 290 },
  };
  it('reflects off a 45 degree edge and stays inside', () => {
    const w = createWorld(diag, { x: 150, y: 150 });
    shoot(w, 0, 0.5); // heading +x, should hit the hypotenuse x+y=400 and bounce toward +y
    let sawDownward = false;
    for (let i = 0; i < 240 * 3; i++) {
      stepWorld(w);
      expect(pointInPolygon(diag.boundary, w.x, w.y)).toBe(true);
      if (w.vy > 20) sawDownward = true;
    }
    expect(sawDownward).toBe(true);
    expect(w.escapes).toBe(0);
  });
  it('perfect mirror: speed along the normal flips, tangent kept (approx e=0.8)', () => {
    const w = createWorld(diag, { x: 200, y: 120 });
    shoot(w, 0, 0.6);
    const v0 = w.vx;
    for (let i = 0; i < 240 && w.vy < 5; i++) stepWorld(w);
    // reflecting (+x) off the x+y=400 wall gives mostly +y
    expect(w.vy).toBeGreaterThan(Math.abs(w.vx) * 0.5);
    expect(v0).toBeGreaterThan(0);
  });
  it('max power at the diagonal never escapes', () => {
    for (let k = 0; k < 36; k++) {
      const w = createWorld(diag, { x: 150, y: 200 });
      shoot(w, (k / 36) * Math.PI * 2, 1);
      for (let i = 0; i < 240 * 4; i++) {
        stepWorld(w);
        expect(pointInPolygon(diag.boundary, w.x, w.y)).toBe(true);
      }
    }
  });
});

describe('gear', () => {
  const room: Hole = {
    ...ALL_HOLES[0],
    walls: [], solids: [], blocks: [], bumpers: [], sand: [], slopes: [], mover: undefined,
    boundary: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }],
    tee: { x: 50, y: 50 }, cup: { x: 380, y: 380 },
    gears: [{ x: 200, y: 200, r: 30, period: 1, phase: 0 }],
  };
  it('is a bouncer: a slow head-on hit leaves at >= ~380 u/s outward', () => {
    const w = createWorld(room, { x: 120, y: 200 });
    shoot(w, 0, 0.12); // ~80 u/s
    let minD = Infinity;
    let outSpeed = 0;
    for (let i = 0; i < 240 * 3; i++) {
      stepWorld(w);
      minD = Math.min(minD, Math.hypot(w.x - 200, w.y - 200));
      if (w.vx < 0) {
        outSpeed = Math.max(outSpeed, -w.vx);
        break;
      }
    }
    expect(minD).toBeGreaterThanOrEqual(30 + BALL_R - 0.5);
    expect(outSpeed).toBeGreaterThanOrEqual(375);
    expect(outSpeed).toBeLessThanOrEqual(MAX_BALL_SPEED + 1);
  });
  it('fast hits are multiplied (x1.3) but capped', () => {
    const w = createWorld(room, { x: 60, y: 200 });
    shoot(w, 0, 0.5); // 340 u/s -> out ~ 440
    for (let i = 0; i < 240 && w.vx >= 0; i++) stepWorld(w);
    expect(-w.vx).toBeGreaterThanOrEqual(379);
    expect(-w.vx).toBeLessThanOrEqual(MAX_BALL_SPEED + 1);
  });
  it('one contact gives one kick (cooldown) and emits a gear event', () => {
    const w = createWorld(room, { x: 120, y: 200 });
    shoot(w, 0, 0.12);
    let kicks = 0;
    for (let i = 0; i < 240; i++) {
      stepWorld(w);
      kicks += w.events.filter((e) => e.type === 'gear').length;
      w.events.length = 0;
    }
    expect(kicks).toBe(1);
  });
  it('a ball trapped between a gear and a wall cannot be pumped forever', () => {
    const trap: Hole = { ...room, boundary: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 400 }, { x: 0, y: 400 }], gears: [{ x: 120, y: 200, r: 30, period: 3, phase: 0 }] };
    const w = createWorld(trap, { x: 200, y: 200 });
    shoot(w, Math.PI, 0.3);
    const steps = settle(w, 30);
    expect(w.moving).toBe(false);
    expect(steps).toBeLessThan(30);
    expect(w.escapes).toBe(0);
  });
});

describe('camera', () => {
  const h = ALL_HOLES[0];
  it('zoomed-in window is about 220x300 and whole-hole view fits the course', () => {
    const W = 390;
    const H = 700;
    const { sFull, sIn } = scaleRange(h, W, H);
    expect(sIn).toBeGreaterThanOrEqual(sFull);
    const b = courseBox(h);
    expect((b.maxX - b.minX) * sFull).toBeLessThanOrEqual(W + 0.01);
    expect((b.maxY - b.minY) * sFull).toBeLessThanOrEqual(H + 0.01);
    expect(PAD).toBeGreaterThan(0);
    const inCam = targetCam(h, W, H, h.tee.x, h.tee.y, 0);
    const full = targetCam(h, W, H, h.tee.x, h.tee.y, 1);
    expect(inCam.s).toBeGreaterThan(full.s);
    // view window at z=0 stays inside the course box
    const hw = W / (2 * inCam.s);
    expect(inCam.cx - hw).toBeGreaterThanOrEqual(b.minX - 1e-6);
  });
  it('converges to the target', () => {
    let c = targetCam(h, 390, 700, 0, 0, 1);
    const t = targetCam(h, 390, 700, h.tee.x, h.tee.y, 0);
    for (let i = 0; i < 240; i++) c = stepCam(c, t, 1 / 60);
    expect(Math.abs(c.s - t.s)).toBeLessThan(0.01);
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
          let contacts = 0;
          for (let i = 0; w.moving && !w.sunk && i < 240 * 20; i++) {
            stepWorld(w);
            contacts += w.events.filter((e) => e.type !== 'rest' && e.type !== 'sunk').length;
            w.events.length = 0;
          }
          const path = [...s.path, `${ang}@${p}`];
          // A one-shot ace that needs 4+ ricochets is a luck shot, not a trivial hole: keep searching.
          if (w.sunk && (stroke > 1 || contacts < 4)) return { strokes: stroke, path };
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
      // regression guard: an idealized player must beat par by at least one stroke
      expect(r!.strokes).toBeLessThanOrEqual(h.par - 1);
    }, 180_000);
  }
});

describe('no spurious reversal', () => {
  it('seed 7: straight up from the tee ends above the tee (55% and 100%)', () => {
    const h = pickHole(7);
    for (const p of [0.55, 1]) {
      const w = createWorld(h);
      shoot(w, -Math.PI / 2, p);
      settle(w, 30);
      expect(w.y).toBeLessThan(h.tee.y);
    }
  });

  it('a slow ball on plain grass never reverses along its velocity axis', () => {
    let total = 0;
    for (const h of ALL_HOLES) {
      const probe = createWorld(h);
      const near = (x: number, y: number, m: number) => {
        for (const s of probe.statics) {
          const abx = s.bx - s.ax;
          const aby = s.by - s.ay;
          const t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (y - s.ay) * aby) / (abx * abx + aby * aby)));
          if (Math.hypot(x - (s.ax + abx * t), y - (s.ay + aby * t)) < m) return true;
        }
        return false;
      };
      const inR = (r: { x: number; y: number; w: number; h: number }, x: number, y: number, m: number) =>
        x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
      let tested = 0;
      for (let x = 40; x < 400; x += 20) {
        for (let y = 40; y < 680; y += 20) {
          if (!pointInPolygon(h.boundary, x, y) || near(x, y, 45)) continue;
          if (h.sand.some((r) => inR(r, x, y, 70)) || h.slopes.some((r) => inR(r, x, y, 70))) continue;
          if (h.gears.some((g) => Math.hypot(x - g.x, y - g.y) < g.r + 70) || h.bumpers.some((b) => Math.hypot(x - b.x, y - b.y) < b.r + 70)) continue;
          if (Math.hypot(x - h.cup.x, y - h.cup.y) < 70) continue;
          if (h.mover && Math.hypot(x - h.mover.x, y - h.mover.y) < 150) continue;
          for (const a of [0, 1.1, 2.3, 4.0]) {
            const w = createWorld(h, { x, y });
            shoot(w, a, 0.06); // ~41 u/s, travels ~35 units
            const dx = Math.cos(a);
            const dy = Math.sin(a);
            let steps = 0;
            while (w.moving && steps++ < 240 * 10) {
              stepWorld(w);
              expect(w.vx * dx + w.vy * dy).toBeGreaterThanOrEqual(-1e-6);
            }
            tested++;
          }
        }
      }
      total += tested;
    }
    expect(total).toBeGreaterThan(200);
  });
});
