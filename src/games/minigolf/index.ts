import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { theme } from '../../core/theme';
import { pickHoles, type Hole } from './holes';
import { DT, createWorld, shoot, stepWorld, type World } from './physics';
import {
  computeView,
  drawBackground,
  drawBanner,
  drawHint,
  drawHole,
  drawPowerBar,
  type Fx,
  type Particle,
} from './render';
import { MAX_STROKES, parText, scoreLabel, strokesText } from './scoring';

const DRAG_MAX_PX = 110;
const CANCEL_PX = 10;
const BANNER_S = 1.5;
const TRANSITION_S = 0.7;
const CONFETTI = [theme.color.coral, theme.color.sun, theme.color.teal, theme.color.sky, theme.color.grape, '#fff'];

type Phase = 'play' | 'sinking' | 'banner' | 'transition' | 'done';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const game: GameModule = {
  id: 'minigolf',
  mount(el: HTMLElement, ctx: GameContext) {
    const holes: Hole[] = pickHoles(ctx.seed);
    const prevUserSelect = el.style.userSelect;
    el.style.userSelect = 'none';
    el.style.overflow = 'hidden';
    const stage = createStage(el);
    const g = stage.ctx;

    let holeIdx = 0;
    let world: World = createWorld(holes[0]);
    let oldWorld: World | null = null;
    let phase: Phase = 'play';
    let phaseT = 0;
    let strokes = 0;
    let holeRecorded = false;
    let shotInFlight = false;
    let finished = false;
    const results: number[] = [];
    let banner = { text: '', sub: '', tone: 'good' as 'good' | 'bad' };
    let acc = 0;
    let sfxCooldown = 0;
    let hintAlpha = 1;
    let everShot = false;
    const fx: Fx = { time: 0, pop: [], sink: null, particles: [], aim: null };
    let oldFx: Fx | null = null;
    const drag = { active: false, sx: 0, sy: 0, cx: 0, cy: 0 };

    const dragPower = () => Math.min(1, Math.hypot(drag.cx - drag.sx, drag.cy - drag.sy) / DRAG_MAX_PX);

    const pushHud = () => {
      const total = results.reduce((a, b) => a + b, 0) + (holeRecorded ? 0 : strokes);
      ctx.onHud({ score: strokesText(total), status: `Hole ${holeIdx + 1} / ${holes.length} · Par ${holes[holeIdx].par}` });
    };
    pushHud();

    const canAim = () => phase === 'play' && !world.moving && !world.sunk && !shotInFlight;

    const confetti = (x: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const sp = 120 + Math.random() * 260;
        fx.particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1.3,
          max: 1.3,
          color: CONFETTI[i % CONFETTI.length],
          size: 6 + Math.random() * 5,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 12,
        } satisfies Particle);
      }
    };

    const startBanner = (sunk: boolean) => {
      const hole = holes[holeIdx];
      const final = sunk ? strokes : MAX_STROKES;
      strokes = final;
      results.push(final);
      holeRecorded = true;
      phase = 'banner';
      phaseT = 0;
      if (sunk) {
        banner = { text: scoreLabel(final, hole.par), sub: strokesText(final), tone: 'good' };
        if (final === 1 || final < hole.par) {
          sfx.great();
          confetti(hole.cup.x, hole.cup.y, 70);
        } else {
          sfx.good();
          confetti(hole.cup.x, hole.cup.y, 24);
        }
        haptic(25);
      } else {
        banner = { text: 'Max strokes', sub: `Counted as ${MAX_STROKES}`, tone: 'bad' };
        sfx.bad();
      }
      pushHud();
    };

    const beginTransition = () => {
      oldWorld = world;
      oldFx = { ...fx, particles: [], aim: null, sink: fx.sink === null ? null : 1 };
      holeIdx++;
      world = createWorld(holes[holeIdx]);
      fx.pop = [];
      fx.sink = null;
      fx.particles = [];
      strokes = 0;
      holeRecorded = false;
      shotInFlight = false;
      phase = 'transition';
      phaseT = 0;
      acc = 0;
      pushHud();
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      phase = 'done';
      const total = results.reduce((a, b) => a + b, 0);
      const par = holes.reduce((a, h) => a + h.par, 0);
      sfx.done();
      ctx.onFinish(total, {
        summary: `${strokesText(total)} · ${parText(total, par)}`,
        stats: [...results.map((r, i) => ({ label: `Hole ${i + 1}`, value: String(r) })), { label: 'Par', value: String(par) }],
      });
    };

    const handleEvents = (now: number) => {
      const evs = world.events;
      for (const e of evs) {
        if (e.type === 'bump') {
          fx.pop[e.index] = 1;
          if (now > sfxCooldown) {
            sfx.hit();
            sfxCooldown = now + 0.07;
          }
        } else if (e.type === 'wall') {
          if (now > sfxCooldown) {
            sfx.tick();
            sfxCooldown = now + 0.07;
          }
        } else if (e.type === 'escape') {
          strokes = Math.min(MAX_STROKES, strokes + 1);
          sfx.bad();
          pushHud();
        }
      }
      evs.length = 0;
    };

    const detach = attachDrag(el, {
      onDown: (p) => {
        if (!canAim()) return;
        drag.active = true;
        drag.sx = drag.cx = p.x;
        drag.sy = drag.cy = p.y;
      },
      onMove: (p) => {
        if (!drag.active) return;
        drag.cx = p.x;
        drag.cy = p.y;
      },
      onUp: (p) => {
        if (!drag.active) return;
        drag.active = false;
        drag.cx = p.x;
        drag.cy = p.y;
        if (!canAim()) return;
        const dx = drag.cx - drag.sx;
        const dy = drag.cy - drag.sy;
        const len = Math.hypot(dx, dy);
        if (len < CANCEL_PX) return;
        shoot(world, Math.atan2(-dy, -dx), Math.min(1, len / DRAG_MAX_PX));
        strokes++;
        shotInFlight = true;
        everShot = true;
        sfx.hit();
        haptic(15);
        pushHud();
      },
      onCancel: () => {
        drag.active = false;
      },
    });

    const stopLoop = startLoop((dt) => {
      const W = stage.width;
      const H = stage.height;
      fx.time += dt;
      phaseT += dt;

      // physics
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 24) {
        stepWorld(world);
        acc -= DT;
        n++;
      }
      if (n >= 24) acc = 0;
      handleEvents(fx.time);

      // anims
      for (let i = 0; i < fx.pop.length; i++) if (fx.pop[i] > 0) fx.pop[i] = Math.max(0, fx.pop[i] - dt * 5);
      for (const p of fx.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 700 * dt;
        p.vx *= 0.99;
        p.rot += p.vr * dt;
        p.life -= dt;
      }
      fx.particles = fx.particles.filter((p) => p.life > 0);
      if (everShot) hintAlpha = Math.max(0, hintAlpha - dt * 2);

      // state machine
      if (phase === 'play') {
        if (world.sunk) {
          phase = 'sinking';
          phaseT = 0;
          fx.sink = 0;
          drag.active = false;
        } else if (shotInFlight && !world.moving) {
          shotInFlight = false;
          if (strokes >= MAX_STROKES) startBanner(false);
        }
        if (drag.active && world.moving) drag.active = false;
      } else if (phase === 'sinking') {
        fx.sink = Math.min(1, phaseT / 0.35);
        if (phaseT >= 0.45) startBanner(true);
      } else if (phase === 'banner') {
        if (phaseT >= BANNER_S) {
          if (holeIdx >= holes.length - 1) finish();
          else beginTransition();
        }
      } else if (phase === 'transition') {
        if (phaseT >= TRANSITION_S) {
          oldWorld = null;
          oldFx = null;
          phase = 'play';
        }
      }

      // aim
      if (drag.active && canAim()) {
        const dx = drag.cx - drag.sx;
        const dy = drag.cy - drag.sy;
        fx.aim = Math.hypot(dx, dy) >= CANCEL_PX ? { angle: Math.atan2(-dy, -dx), power: dragPower() } : null;
      } else fx.aim = null;

      // draw
      drawBackground(g, W, H);
      const view = computeView(W, H);
      if (phase === 'transition' && oldWorld && oldFx) {
        const e = ease(Math.min(1, phaseT / TRANSITION_S));
        drawHole(g, oldWorld, view, -W * e, oldFx);
        drawHole(g, world, view, W * (1 - e), fx);
      } else {
        drawHole(g, world, view, 0, fx);
      }
      if (fx.aim) drawPowerBar(g, W, H, fx.aim.power);
      else if (holeIdx === 0 && phase === 'play') drawHint(g, W, H, 'Drag back anywhere to aim, release to putt', hintAlpha);
      if (phase === 'banner' || phase === 'done') drawBanner(g, W, H, banner.text, banner.sub, phaseT, banner.tone);
    });

    return () => {
      stopLoop();
      detach();
      stage.destroy();
      el.style.userSelect = prevUserSelect;
    };
  },
};

export default game;
