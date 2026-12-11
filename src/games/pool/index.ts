/**
 * 8 Ball (daily single-turn challenge). See rules.ts for the rule decisions.
 *
 * Controls: drag on the table to rotate the cue (slow drags = fine aim, quick sweeps = coarse; arrow keys on
 * desktop), pull the power handle on the left DOWN and release to shoot, tap the cue-ball icon on the right to
 * set spin, tap a pocket to call it once only the 8 is left.
 */
import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { theme } from '../../core/theme';
import { BALL_R, DT, POCKETS, ballById, createWorld, shoot, stepWorld, type Ball, type World } from './physics';
import { castAim } from './aim';
import { generateTable } from './table';
import { callPocket, initTurn, isLegalFirstContact, maxScore, resolveShot, summaryOf, type ShotResult, type TurnState } from './rules';
import {
  computeLayout, drawAimGuide, drawBackground, drawBall3D, drawBanner, drawCue, drawGroupPill, drawPrompt,
  drawPowerStick, drawSpinButton, stickGeom, drawSpinModal, drawTable, drawTray, px, py, spinModalRect, type Layout,
} from './render';

type Phase = 'aim' | 'striking' | 'rolling' | 'banner' | 'done';
type Mode = 'none' | 'aim' | 'power' | 'spinBtn' | 'tap' | 'modalDot';

const STRIKE_S = 0.09;
const PULL_PX = 34;
const SINK_S = 0.26;

const game: GameModule = {
  id: 'pool',
  mount(el: HTMLElement, ctx: GameContext) {
    const layout = generateTable(ctx.seed);
    const prevSel = el.style.userSelect;
    el.style.userSelect = 'none';
    el.style.overflow = 'hidden';
    const stage = createStage(el);
    const g = stage.ctx;

    const world: World = createWorld(layout.cue, layout.balls);
    let st: TurnState = initTurn(layout.group, layout.own);
    let phase: Phase = 'aim';
    let phaseT = 0;
    let finished = false;
    let time = 0;
    let acc = 0;
    let banner = { text: '', tone: 'info' as 'good' | 'bad' | 'info', age: 99, life: 1.2 };
    let pending: ShotResult | null = null;
    let power = 0;
    let strikePower = 0;
    let strikeSpin = { x: 0, y: 0 };
    let spin = { x: 0, y: 0 };
    let spinOpen = false;
    let mode: Mode = 'none';
    let down = { x: 0, y: 0 };
    let last = { x: 0, y: 0, t: 0 };
    let powerStep = 0;
    let flash = 0;
    let sfxCool = 0;
    const trayPop: Record<number, number> = {};
    const sinking: { id: number; pocket: number; x: number; y: number; vx: number; vy: number; t: number; q: Ball }[] = [];
    const parts: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];

    const nearestTarget = () => {
      const cue = world.balls[0];
      const ids = st.phase === 'eight' ? [8] : st.remaining;
      let best = Infinity;
      let ang = -Math.PI / 2;
      for (const b of world.balls) {
        if (b.pocketed || !ids.includes(b.id)) continue;
        const d = Math.hypot(b.x - cue.x, b.y - cue.y);
        if (d < best) {
          best = d;
          ang = Math.atan2(b.y - cue.y, b.x - cue.x);
        }
      }
      return ang;
    };
    let angle = nearestTarget();

    const pushHud = () => {
      const n = st.potted + st.bonus;
      const grp = st.group === 'solids' ? 'Solids' : 'Stripes';
      ctx.onHud({
        score: `${n} ball${n === 1 ? '' : 's'}`,
        status: st.phase === 'eight' ? `${grp} · call the 8` : `${grp} · ${st.remaining.length} left`,
      });
    };
    pushHud();

    const L = (): Layout => computeLayout(stage.width, stage.height);
    const canAct = () => phase === 'aim' && !spinOpen;
    const eightCall = () => st.phase === 'eight';
    const needCall = () => eightCall() && st.calledPocket === null;

    const say = (text: string, tone: 'good' | 'bad' | 'info', life = 1.2) => {
      banner = { text, tone, age: 0, life };
    };
    const burst = (x: number, y: number, n: number, colors: string[]) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 180;
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.8 + Math.random() * 0.4, color: colors[i % colors.length] });
      }
    };

    const fire = () => {
      shoot(world, angle, strikePower, strikeSpin);
      phase = 'rolling';
      phaseT = 0;
      sfx.hit();
      haptic(18 + Math.round(strikePower * 30));
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      phase = 'done';
      const total = st.groupTotal;
      const eightTxt = st.eight === 'cleared' ? 'Cleared' : st.eight === 'early' ? 'Sank it early' : st.eight === 'missed' ? 'Missed' : 'Not reached';
      sfx.done();
      haptic([20, 40, 20, 40, 60]);
      ctx.onFinish(st.score, {
        summary: summaryOf(st),
        stats: [
          { label: 'Group', value: st.group === 'solids' ? 'Solids' : 'Stripes' },
          { label: 'Balls pocketed', value: st.eight === 'early' ? `0 of ${total} (8 sunk early)` : `${st.potted} of ${total}` },
          { label: 'The 8', value: eightTxt },
          { label: 'Shots', value: String(st.shots) },
          { label: 'Max possible', value: String(maxScore(total)) },
        ],
      });
    };

    const handleEvents = () => {
      for (const e of world.events) {
        if (e.type === 'ball') {
          if (time > sfxCool && e.speed > 8) {
            sfx.hit();
            haptic(e.speed > 120 ? 16 : 8);
            sfxCool = time + 0.05;
          }
        } else if (e.type === 'rail') {
          if (time > sfxCool && e.speed > 15) {
            sfx.tick();
            haptic(5);
            sfxCool = time + 0.05;
          }
        } else if (e.type === 'pocket') {
          const b = ballById(world, e.id)!;
          sinking.push({ id: e.id, pocket: e.pocket, x: e.x, y: e.y, vx: e.vx, vy: e.vy, t: 0, q: { ...b } });
          if (e.id === 0) {
            sfx.bad();
            haptic([20, 40, 20]);
          } else {
            sfx.good();
            haptic([12, 30, 22]);
            trayPop[e.id] = 1;
          }
        }
      }
      world.events.length = 0;
    };

    const resolve = () => {
      const res = resolveShot(st, {
        firstContact: world.shot.firstContact,
        pocketed: world.shot.pocketed.slice(),
        cuePocketed: !!ballById(world, 0)?.pocketed,
      });
      st = res.state;
      pushHud();
      pending = res;
      phase = 'banner';
      phaseT = 0;
      if (res.continues) {
        const tone = res.message === 'Call your pocket' ? 'info' : 'good';
        say(res.message, tone, res.message === 'Call your pocket' ? 1.1 : 0.9);
        if (tone === 'good') sfx.great();
      } else {
        const bad = st.end !== 'cleared';
        say(res.message, bad ? 'bad' : 'good', 1.7);
        if (st.end === 'cleared') {
          sfx.great();
          haptic([25, 40, 25, 40, 70]);
          for (const c of POCKETS) burst(px(L(), c.x), py(L(), c.y), 14, [theme.color.sun, theme.color.coral, theme.color.sky, '#fff']);
        } else {
          sfx.bad();
          haptic([30, 50, 30]);
        }
      }
    };

    const rotate = (p: { x: number; y: number; t: number }) => {
      const l = L();
      const cue = world.balls[0];
      const cx = px(l, cue.x);
      const cy = py(l, cue.y);
      const rx = last.x - cx;
      const ry = last.y - cy;
      const d2 = Math.max(rx * rx + ry * ry, 130 * 130);
      const mx = p.x - last.x;
      const my = p.y - last.y;
      const dt = Math.max(1, p.t - last.t) / 1000;
      const speed = Math.hypot(mx, my) / dt;
      // slow drags rotate finely (~0.3x), fast sweeps are 1:1
      const gain = 0.3 + 0.7 * Math.min(1, Math.max(0, (speed - 60) / 500));
      angle += ((rx * my - ry * mx) / d2) * gain;
      last = { x: p.x, y: p.y, t: p.t };
    };

    const inSlider = (x: number, y: number) => {
      const s = L().slot;
      return Math.abs(x - s.x) <= s.w / 2 + 12 && y >= s.top - 10 && y <= s.bottom + 10;
    };
    const inSpinBtn = (x: number, y: number) => {
      const s = L().spin;
      return Math.hypot(x - s.x, y - s.y) <= s.r + 12;
    };
    const setSpinFromModal = (x: number, y: number) => {
      const m = spinModalRect(stage.width, stage.height);
      let sx = (x - m.cx) / (m.r * 0.86);
      let sy = -(y - m.cy) / (m.r * 0.86);
      const l = Math.hypot(sx, sy);
      if (l > 1) {
        sx /= l;
        sy /= l;
      }
      spin = { x: Math.round(sx * 100) / 100, y: Math.round(sy * 100) / 100 };
    };
    const inRect = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

    const detach = attachDrag(el, {
      onDown: (p) => {
        down = { x: p.x, y: p.y };
        last = { x: p.x, y: p.y, t: p.t };
        mode = 'none';
        if (spinOpen) {
          const m = spinModalRect(stage.width, stage.height);
          if (inRect(p.x, p.y, m.done)) {
            spinOpen = false;
            haptic(8);
          } else if (inRect(p.x, p.y, m.reset)) {
            spin = { x: 0, y: 0 };
            haptic(8);
          } else if (Math.hypot(p.x - m.cx, p.y - m.cy) <= m.r + 24) {
            mode = 'modalDot';
            setSpinFromModal(p.x, p.y);
            haptic(5);
          } else spinOpen = false;
          return;
        }
        if (!canAct()) return;
        if (inSpinBtn(p.x, p.y)) {
          mode = 'spinBtn';
          return;
        }
        if (inSlider(p.x, p.y)) {
          if (needCall()) {
            flash = 1;
            say('Call your pocket', 'info', 1);
            haptic([8, 30, 8]);
            return;
          }
          mode = 'power';
          power = 0;
          powerStep = 0;
          haptic(6);
          return;
        }
        mode = needCall() ? 'tap' : 'aim';
        if (needCall()) mode = 'tap';
      },
      onMove: (p) => {
        if (mode === 'aim') rotate(p);
        else if (mode === 'tap' && Math.hypot(p.x - down.x, p.y - down.y) > 8) {
          mode = 'aim';
          last = { x: p.x, y: p.y, t: p.t };
        } else if (mode === 'power') {
          power = Math.min(1, Math.max(0, (p.y - down.y) / stickGeom(L()).travel));
          const step = Math.floor(power * 10 + 1e-6);
          if (step !== powerStep) {
            if (step > powerStep) haptic(step >= 10 ? 16 : 4);
            sfx.select(step);
            powerStep = step;
          }
        } else if (mode === 'modalDot') setSpinFromModal(p.x, p.y);
      },
      onUp: (p) => {
        const m = mode;
        mode = 'none';
        if (m === 'power') {
          if (power >= 0.04 && canAct()) {
            strikePower = power;
            strikeSpin = { ...spin };
            phase = 'striking';
            phaseT = 0;
          } else power = 0;
        } else if (m === 'spinBtn') {
          if (inSpinBtn(p.x, p.y) && canAct()) {
            spinOpen = true;
            haptic(8);
          }
        } else if (m === 'tap' && needCall() && canAct()) {
          const l = L();
          let best = -1;
          let bd = 34;
          POCKETS.forEach((pk, i) => {
            const d = Math.hypot(p.x - px(l, pk.x), p.y - py(l, pk.y));
            if (d < bd) {
              bd = d;
              best = i;
            }
          });
          if (best >= 0) {
            st = callPocket(st, best);
            sfx.good();
            haptic([8, 20, 14]);
            say('Pocket called', 'info', 0.7);
          }
        }
      },
      onCancel: () => {
        mode = 'none';
        power = 0;
      },
    });

    const onKey = (e: KeyboardEvent) => {
      if (!canAct()) return;
      const step = e.shiftKey ? 0.02 : 0.003;
      if (e.key === 'ArrowLeft') angle -= step;
      else if (e.key === 'ArrowRight') angle += step;
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);

    const stopLoop = startLoop((dt) => {
      const l = L();
      const W = stage.width;
      const H = stage.height;
      time += dt;
      phaseT += dt;
      banner.age += dt;
      flash = Math.max(0, flash - dt * 2);
      for (const k of Object.keys(trayPop)) trayPop[+k] = Math.max(0, trayPop[+k] - dt * 3);

      if (phase === 'rolling') {
        // real time, always: no fast-forward (it made balls look like they gained speed)
        acc += dt;
        let n = 0;
        while (acc >= DT && n < 200) {
          stepWorld(world);
          acc -= DT;
          n++;
          if (!world.moving) break;
        }
        if (n >= 200) acc = 0;
        handleEvents();
        if (!world.moving && phaseT > 0.1) resolve();
      } else if (phase === 'striking') {
        if (phaseT >= STRIKE_S) fire();
      } else if (phase === 'banner') {
        if (phaseT >= banner.life) {
          if (pending && pending.continues) {
            phase = 'aim';
            phaseT = 0;
            power = 0;
            angle = nearestTarget();
            if (eightCall()) say('Call your pocket', 'info', 1.0);
          } else finish();
          pending = null;
        }
      }
      for (const s of sinking) s.t += dt;
      for (let i = sinking.length - 1; i >= 0; i--) if (sinking[i].t > SINK_S) sinking.splice(i, 1);
      for (const p of parts) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 500 * dt;
        p.life -= dt;
      }
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);

      // ---- draw ----
      drawBackground(g, W, H);
      drawTable(g, l, st.calledPocket, phase === 'aim' && needCall(), time);
      const r = BALL_R * l.sc;

      // aim guide first (under balls)
      const cue = world.balls[0];
      const showAim = (phase === 'aim' || phase === 'striking') && !cue.pocketed;
      if (showAim && !spinOpen) {
        const others = world.balls.filter((b) => !b.pocketed && b.id !== 0);
        const hit = castAim(cue.x, cue.y, angle, others);
        drawAimGuide(g, l, cue, angle, hit, 0.95, hit.hitId !== null && !isLegalFirstContact(st, hit.hitId));
      }
      for (const b of world.balls) {
        if (b.pocketed) continue;
        drawBall3D(g, px(l, b.x), py(l, b.y), r, b.id, b);
      }
      for (const s of sinking) {
        // keeps rolling the way it was going while dropping into the hole: no snap, no pull
        const pk = POCKETS[s.pocket];
        const k = Math.min(1, s.t / SINK_S);
        const e = k * k;
        const sp = Math.hypot(s.vx, s.vy) || 1;
        const carry = Math.min(sp, 60) * s.t * (1 - e);
        const x = px(l, s.x + (pk.x - s.x) * e + (s.vx / sp) * carry);
        const y = py(l, s.y + (pk.y - s.y) * e + (s.vy / sp) * carry);
        const rr = r * (1 - 0.45 * e);
        drawBall3D(g, x, y, rr, s.id, s.q, 1);
        g.beginPath();
        g.arc(x, y, rr, 0, Math.PI * 2);
        g.fillStyle = `rgba(4,6,26,${0.85 * e})`;
        g.fill();
      }
      if (showAim && !spinOpen) {
        let gap = r + 3;
        if (phase === 'striking') gap = r + 3 + strikePower * PULL_PX * (1 - Math.min(1, phaseT / STRIKE_S) ** 2);
        else if (mode === 'power') gap = r + 3 + power * PULL_PX;
        drawCue(g, l, cue, angle, gap, 1);
      }
      for (const p of parts) {
        g.globalAlpha = Math.min(1, p.life * 2);
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }

      // ---- HUD / controls ----
      drawGroupPill(g, 12, 8, st.group, st.phase === 'eight');
      drawTray(g, l, layout.own, st.remaining, st.eight, st.phase === 'eight', trayPop);
      const controls = phase === 'aim';
      g.save();
      g.globalAlpha = controls ? 1 : 0.25;
      drawPowerStick(g, l, phase === 'striking' ? strikePower * (1 - Math.min(1, phaseT / STRIKE_S) ** 2) : power, controls && !needCall(), mode === 'power', time);
      drawSpinButton(g, l, spin, controls);
      g.restore();
      if (controls && needCall()) drawPrompt(g, W / 2 + 40, 8, flash > 0 ? 'Tap a pocket first!' : 'Call your pocket', time);
      else if (controls && !spinOpen && st.shots === 0 && mode === 'none' && power === 0) {
        g.fillStyle = theme.color.inkSoft;
        g.font = `600 13px ${theme.font.body}`;
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillText('Drag to aim · pull power to shoot', W - 12, 23);
      }
      if (banner.age < banner.life) drawBanner(g, W, l.ty + l.th * 0.5, banner.text, banner.age, banner.tone, banner.life);
      if (spinOpen) drawSpinModal(g, W, H, spin);
    });

    return () => {
      stopLoop();
      detach();
      window.removeEventListener('keydown', onKey);
      stage.destroy();
      el.style.userSelect = prevSel;
    };
  },
};

export default game;
