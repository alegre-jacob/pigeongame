import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { BALL_Y0, Game, LEVEL1_AT, LEVEL2_AT, resultDetail } from './sim';
import type { Flick } from './sim';
import { ballScreen, createFX, makeCam, render, spawnMake, updateFX } from './render';

/** How much of the drag the resting ball follows, and the window used to measure release velocity. */
const FOLLOW = 0.35;
const VEL_WINDOW_MS = 90;

interface Sample {
  x: number;
  y: number;
  t: number;
}

function mount(el: HTMLElement, ctx: GameContext): () => void {
  const stage = createStage(el);
  const prevSelect = el.style.userSelect;
  el.style.userSelect = 'none';
  el.style.touchAction = 'none';
  const game = new Game(ctx.seed);
  const fx = createFX();
  const drag = { active: false, dx: 0, dy: 0 };
  let samples: Sample[] = [];
  let downAt = { x: 0, y: 0 };
  let ballAge = 0;
  let time = 0;
  let finished = false;
  let lastHud = '';

  const pushHud = () => {
    const status = !game.started
      ? 'Flick up to shoot'
      : game.baskets >= LEVEL2_AT
        ? 'Hoop moving fast!'
        : game.baskets >= LEVEL1_AT
          ? 'Hoop moving!'
          : `Hoop moves at ${LEVEL1_AT}`;
    const hud = { timeLeft: Math.ceil(game.timeLeft - 1e-6), score: String(game.baskets), status };
    const key = `${hud.timeLeft}|${hud.score}|${hud.status}`;
    if (key === lastHud) return;
    lastHud = key;
    ctx.onHud(hud);
  };

  const nearBall = (x: number, y: number) => {
    const cam = makeCam(stage.width, stage.height);
    const b = ballScreen(cam, game.ball.x, BALL_Y0, 0);
    // generous: anywhere on/around the ball or in the lower part of the play area
    return Math.hypot(x - b.x, y - b.y) < b.r * 2.6 || (y > b.y - b.r * 1.5 && Math.abs(x - cam.cx) < cam.pw / 2);
  };

  /** Release velocity (screen heights / s) from the last ~90ms of the drag. */
  const releaseFlick = (): Flick => {
    const last = samples[samples.length - 1];
    if (!last) return { vx: 0, vy: 0 };
    let first = last;
    for (let i = samples.length - 1; i >= 0; i--) {
      if (last.t - samples[i].t > VEL_WINDOW_MS) break;
      first = samples[i];
    }
    const dt = Math.max(last.t - first.t, 12) / 1000;
    const H = makeCam(stage.width, stage.height).ph;
    return { vx: (last.x - first.x) / dt / H, vy: (last.y - first.y) / dt / H };
  };

  const detach = attachDrag(stage.canvas, {
    onDown(p) {
      if (!game.canShoot() || !nearBall(p.x, p.y)) return;
      drag.active = true;
      downAt = { x: p.x, y: p.y };
      drag.dx = 0;
      drag.dy = 0;
      samples = [p];
    },
    onMove(p) {
      if (!drag.active) return;
      samples.push(p);
      if (samples.length > 16) samples.shift();
      drag.dx = Math.max(-60, Math.min(60, (p.x - downAt.x) * FOLLOW));
      drag.dy = Math.max(-90, Math.min(30, (p.y - downAt.y) * FOLLOW));
    },
    onUp(p) {
      if (!drag.active) return;
      samples.push(p);
      drag.active = false;
      drag.dx = drag.dy = 0;
      if (game.shoot(releaseFlick())) {
        sfx.whoosh();
        haptic(10);
        pushHud();
      }
    },
    onCancel() {
      drag.active = false;
      drag.dx = drag.dy = 0;
    },
  });

  const stop = startLoop((dt) => {
    time += dt;
    const before = game.phase;
    const events = game.step(dt);
    if (before !== 'ready' && game.phase === 'ready') ballAge = 0;
    else ballAge += dt;
    if (!game.canShoot()) drag.active = false;
    const cam = makeCam(stage.width, stage.height);
    for (const e of events) {
      if (e === 'rim') {
        sfx.hit();
        haptic(6);
      } else if (e === 'board') sfx.tick();
      else if (e === 'make') {
        (game.lastSwish ? sfx.great : sfx.good)();
        haptic(game.lastSwish ? [12, 30, 24] : [14, 30, 14]);
        spawnMake(fx, cam, game.hoop, game.lastSwish);
      } else if (e === 'miss') sfx.bad();
      else if (e === 'timeup') sfx.done();
      else if (e === 'done' && !finished) {
        finished = true;
        ctx.onFinish(game.baskets, resultDetail(game));
      }
    }
    updateFX(fx, game, dt);
    pushHud();
    render(stage.ctx, { game, fx, cam, drag, hint: true, ballAge, t: time });
  });

  pushHud();

  return () => {
    stop();
    detach();
    stage.destroy();
    el.style.userSelect = prevSelect;
  };
}

const basketball: GameModule = { id: 'basketball', mount };
export default basketball;
