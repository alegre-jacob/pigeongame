import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { theme } from '../../core/theme';
import { pickHole } from './holes';
import { INTRO_S, ROLL_Z, SETTLE_DELAY, stepCam, targetCam, type Cam } from './camera';
import { BALL_R, DT, createWorld, shoot, stepWorld, type World } from './physics';
import {
  drawBackground,
  drawBanner,
  drawHint,
  drawHole,
  drawMapButton,
  mapButtonRect,
  drawPowerBar,
  initBallDots,
  rollBall,
  type Fx,
  type Particle,
} from './render';
import { MAX_STROKES, resultLabel, scoreLabel, strokesText } from './scoring';

const DRAG_MAX_PX = 110;
const CANCEL_PX = 10;
const BANNER_S = 1.5;
const CONFETTI = [theme.color.coral, theme.color.sun, theme.color.teal, theme.color.sky, theme.color.grape, '#fff'];

type Phase = 'play' | 'sinking' | 'banner' | 'done';

const game: GameModule = {
  id: 'minigolf',
  mount(el: HTMLElement, ctx: GameContext) {
    const hole = pickHole(ctx.seed);
    const prevUserSelect = el.style.userSelect;
    el.style.userSelect = 'none';
    el.style.overflow = 'hidden';
    const stage = createStage(el);
    const g = stage.ctx;

    const world: World = createWorld(hole);
    let phase: Phase = 'play';
    let phaseT = 0;
    let strokes = 0;
    let shotInFlight = false;
    let finished = false;
    let banner = { text: '', sub: '', tone: 'good' as 'good' | 'bad' };
    let acc = 0;
    let introT = 0;
    let overview = false;
    let toggleAge = 1;
    let btnPress = false;
    let restAge = 0;
    let cam: Cam = targetCam(hole, stage.width, stage.height, hole.tee.x, hole.tee.y, 1);
    let sfxCooldown = 0;
    let hintAlpha = 1;
    let everShot = false;
    const fx: Fx = { time: 0, pop: [], gearPop: [], gearSpin: [], gearSpinV: [], sink: null, particles: [], aim: null, ballDots: initBallDots() };
    let rollX = world.x;
    let rollY = world.y;
    const drag = { active: false, sx: 0, sy: 0, cx: 0, cy: 0 };

    let powerStep = 0;
    const btnVisible = () => introT >= INTRO_S && phase === 'play' && !world.moving && !world.sunk && !shotInFlight;
    const hitBtn = (px: number, py: number) => {
      const b = mapButtonRect(stage.width);
      return px >= b.x - 4 && px <= b.x + b.s + 4 && py >= b.y - 4 && py <= b.y + b.s + 4;
    };
    const dragPower = () => Math.min(1, Math.hypot(drag.cx - drag.sx, drag.cy - drag.sy) / DRAG_MAX_PX);

    const pushHud = () => ctx.onHud({ score: strokesText(strokes), status: `Par ${hole.par}` });
    pushHud();

    const canAim = () => introT >= INTRO_S && phase === 'play' && !world.moving && !world.sunk && !shotInFlight;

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
      strokes = sunk ? strokes : MAX_STROKES;
      phase = 'banner';
      phaseT = 0;
      if (sunk) {
        banner = { text: scoreLabel(strokes, hole.par), sub: strokesText(strokes), tone: 'good' };
        if (strokes === 1 || strokes < hole.par) {
          sfx.great();
          confetti(hole.cup.x, hole.cup.y, 70);
        } else {
          sfx.good();
          confetti(hole.cup.x, hole.cup.y, 24);
        }
        haptic(strokes === 1 || strokes < hole.par ? [25, 50, 40] : 25);
      } else {
        banner = { text: 'Max strokes', sub: `Counted as ${MAX_STROKES}`, tone: 'bad' };
        sfx.bad();
        haptic([15, 50, 15]);
      }
      pushHud();
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      phase = 'done';
      const res = resultLabel(strokes, hole.par);
      sfx.done();
      ctx.onFinish(strokes, {
        summary: `${strokesText(strokes)} · ${res}`,
        stats: [
          { label: 'Strokes', value: String(strokes) },
          { label: 'Par', value: String(hole.par) },
          { label: 'Result', value: res },
        ],
      });
    };

    const handleEvents = (now: number) => {
      const evs = world.events;
      for (const e of evs) {
        if (e.type === 'bump') {
          fx.pop[e.index] = 1;
          if (now > sfxCooldown) {
            sfx.hit();
            haptic(12);
            sfxCooldown = now + 0.07;
          }
        } else if (e.type === 'gear') {
          fx.gearPop[e.index] = 1;
          sfx.hit();
          haptic(20);
          sfxCooldown = fx.time + 0.07;
        } else if (e.type === 'wall') {
          if (now > sfxCooldown) {
            sfx.tick();
            haptic(6);
            sfxCooldown = now + 0.07;
          }
        } else if (e.type === 'escape') {
          strokes = Math.min(MAX_STROKES, strokes + 1);
          sfx.bad();
          haptic([15, 50, 15]);
          pushHud();
        }
      }
      evs.length = 0;
    };

    const detach = attachDrag(el, {
      onDown: (p) => {
        if (btnVisible() && hitBtn(p.x, p.y)) {
          btnPress = true;
          return;
        }
        if (!canAim()) return;
        if (overview) {
          overview = false;
          toggleAge = 0;
        }
        drag.active = true;
        drag.sx = drag.cx = p.x;
        drag.sy = drag.cy = p.y;
        powerStep = 0;
        haptic(5);
      },
      onMove: (p) => {
        if (!drag.active) return;
        drag.cx = p.x;
        drag.cy = p.y;
        // a light tick each time the pull crosses another 20% of power
        const step = Math.floor(dragPower() * 5 + 1e-6);
        if (step !== powerStep) {
          if (step > powerStep) haptic(step >= 5 ? 14 : 5);
          powerStep = step;
        }
      },
      onUp: (p) => {
        if (btnPress) {
          btnPress = false;
          if (btnVisible() && hitBtn(p.x, p.y)) {
            overview = !overview;
            toggleAge = 0;
          }
          return;
        }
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
        btnPress = false;
        drag.active = false;
      },
    });

    const stopLoop = startLoop((dt) => {
      const W = stage.width;
      const H = stage.height;
      fx.time += dt;
      introT += dt;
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
      rollBall(fx.ballDots, world.x - rollX, world.y - rollY, BALL_R);
      rollX = world.x;
      rollY = world.y;
      for (let i = 0; i < fx.gearSpinV.length; i++) {
        fx.gearSpin[i] = (fx.gearSpin[i] ?? 0) + fx.gearSpinV[i] * dt;
        fx.gearSpinV[i] *= Math.exp(-2.5 * dt);
      }
      for (let i = 0; i < fx.gearPop.length; i++) if (fx.gearPop[i] > 0) fx.gearPop[i] = Math.max(0, fx.gearPop[i] - dt * 4);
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
        if (phaseT >= BANNER_S) finish();
      }

      // aim
      if (drag.active && canAim()) {
        const dx = drag.cx - drag.sx;
        const dy = drag.cy - drag.sy;
        fx.aim = Math.hypot(dx, dy) >= CANCEL_PX ? { angle: Math.atan2(-dy, -dx), power: dragPower() } : null;
      } else fx.aim = null;

      // camera: overview intro, zoom out with pull, wide while rolling, ease in at rest
      if (!world.moving && !shotInFlight) restAge += dt;
      else restAge = 0;
      let z = 0;
      let fxp = world.x;
      let fyp = world.y;
      if (introT < INTRO_S) z = 1;
      else if (phase !== 'play') {
        z = 0.45;
        fxp = hole.cup.x;
        fyp = hole.cup.y;
      } else if (drag.active && canAim()) z = dragPower();
      else if (overview && !world.moving && !shotInFlight) z = 1;
      else if (world.moving || shotInFlight) z = ROLL_Z;
      else if (restAge < SETTLE_DELAY) z = ROLL_Z;
      if (overview && (world.moving || shotInFlight)) {
        overview = false;
        toggleAge = 0;
      }
      toggleAge += dt;
      cam = stepCam(cam, targetCam(hole, W, H, fxp, fyp, z), dt, toggleAge < 0.4 ? 2.6 : 1);

      // draw
      drawBackground(g, W, H);
      drawHole(g, world, cam, W, H, fx);
      if (btnVisible() && !drag.active) drawMapButton(g, W, overview, btnPress);
      if (fx.aim) drawPowerBar(g, W, H, fx.aim.power);
      else if (phase === 'play' && introT >= INTRO_S) drawHint(g, W, H, 'Drag back anywhere to aim, release to putt', hintAlpha);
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
