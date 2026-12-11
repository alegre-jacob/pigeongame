import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import {
  ARROWS_PER_END,
  ENDS,
  aimElapsed,
  drawFrac,
  flightTime,
  genConditions,
  impactPoint,
  CUT_FLASH_SECS,
  HOLD_SECS,
  aimTarget,
  reloadSlide,
  BOW_OUT,
  holdState,
  springStep,
  releaseOutcome,
  ringVisible,
  reticleAlpha,
  scoreShot,
  swayOffset,
  windGlyph,
} from './sim';
import type { SpringState, Vec, Wind } from './sim';
import { BANNER_SECS, layout, makeParticles, render } from './render';
import type { Phase, StuckArrow, View } from './render';

const AIM_LIMIT = 2.6; // tu, keeps the reticle on-screen-ish

function mount(el: HTMLElement, ctx: GameContext): () => void {
  const stage = createStage(el);
  const prevSelect = el.style.userSelect;
  el.style.userSelect = 'none';
  const ends = genConditions(ctx.seed);
  const particles = makeParticles(ctx.seed);

  let phase: Phase = 'banner';
  let phaseT = 0;
  let time = 0;
  let endIdx = 0;
  let arrowIdx = 0;
  let total = 0;
  let tens = 0;
  const arrowScores: number[] = [];
  let stuck: StuckArrow[] = [];
  let pop: StuckArrow | null = null;
  let hint = true;
  let finished = false;

  // drawing state
  let held = 0;
  let wasFull = false;
  let lastP: Vec = { x: 0, y: 0 };
  let anchor: Vec = { x: 0, y: 0 };
  let spring: SpringState = { x: 0, y: 0, vx: 0, vy: 0 }; // lagged reticle, tu, y up
  // wind display state
  let prevWind: Wind = ends[0].winds[0];
  let windT = 0;
  // flight state
  let flightDur = 0.8;
  let impact: Vec = { x: 0, y: 0 };
  let landSfx = false;
  let bowSlide = 0;
  let ringBuzzed = false;
  let reloadT = 99; // seconds since the hard cut (drives the reload bow flourish)
  let cutT = 99;

  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
  };

  const pushHud = () => {
    const wind = ends[endIdx].winds[Math.min(arrowIdx, ARROWS_PER_END - 1)];
    ctx.onHud({
      score: `${total} pts`,
      status: `${ends[endIdx].distance}m · Arrow ${Math.min(arrowIdx + 1, ARROWS_PER_END)} / ${ARROWS_PER_END} · Wind ${wind.speed.toFixed(1)} ${windGlyph(wind.angle)}`,
    });
  };

  const resetAim = () => {
    held = 0;
    wasFull = false;
    const st = ends[endIdx].sway[arrowIdx].start;
    spring = { x: st.x, y: st.y, vx: 0, vy: 0 };
  };

  const curWind = () => ends[endIdx].winds[arrowIdx];
  /** Remember the wind we are leaving and restart the panel's spin animation. */
  const windChanged = (from: Wind) => {
    prevWind = from;
    windT = 0;
  };

  const startEnd = () => {
    stuck = [];
    pop = null;
    arrowIdx = 0;
    resetAim();
    setPhase('banner');
    pushHud();
  };

  const clampAim = (v: number) => Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, v));

  const currentAim = (): Vec => {
    if (!wasFull) return { x: spring.x, y: spring.y };
    const s = swayOffset(ends[endIdx].sway[arrowIdx], held, aimElapsed(held));
    return { x: spring.x + s.x, y: spring.y + s.y };
  };

  const fire = () => {
    const e = ends[endIdx];
    impact = impactPoint(currentAim(), e.distance, curWind());
    flightDur = flightTime(e.distance);
    hint = false;
    landSfx = false;
    setPhase('flying');
    sfx.whoosh();
    haptic(8);
  };

  const land = () => {
    const sc = scoreShot(impact);
    total += sc.ring;
    arrowScores.push(sc.ring);
    if (sc.ring === 10) tens++;
    const arrow: StuckArrow = { x: impact.x, y: impact.y, ring: sc.ring, age: 0 };
    if (sc.ring > 0) stuck.push(arrow);
    pop = { ...arrow };
    sfx.hit();
    haptic(sc.ring === 0 ? [15, 50, 15] : sc.ring === 10 ? [20, 40, 30] : sc.ring >= 9 ? 20 : 10);
    setPhase('landed');
    pushHud();
  };

  const advance = () => {
    const leaving = curWind();
    arrowIdx++;
    if (arrowIdx >= ARROWS_PER_END) {
      endIdx++;
      if (endIdx >= ENDS) {
        endIdx = ENDS - 1;
        arrowIdx = ARROWS_PER_END - 1;
        finish();
        return;
      }
      startEnd();
      windChanged(leaving);
      cutT = 0;
      return;
    }
    resetAim();
    windChanged(leaving);
    cutT = 0;
    reloadT = 0;
    setPhase('ready');
    pushHud();
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    setPhase('finished');
    sfx.done();
    ctx.onFinish(total, {
      summary: `${total} pts · ${tens} ${tens === 1 ? 'ten' : 'tens'} · ${ends[0].distance}m`,
      stats: [
        { label: 'Arrow 1', value: String(arrowScores[0] ?? 0) },
        { label: 'Arrow 2', value: String(arrowScores[1] ?? 0) },
        { label: 'Arrow 3', value: String(arrowScores[2] ?? 0) },
        { label: 'Distance', value: `${ends[0].distance}m` },
        { label: 'Tens', value: String(tens) },
      ],
    });
  };

  // ---- input ----
  const detach = attachDrag(stage.canvas, {
    onDown(p) {
      if (phase !== 'ready') return;
      lastP = { x: p.x, y: p.y };
      anchor = lastP;
      resetAim();
      ringBuzzed = false;
      setPhase('drawing');
      haptic(6);
    },
    onMove(p) {
      if (phase !== 'drawing') return;
      lastP = { x: p.x, y: p.y };
    },
    onUp() {
      if (phase !== 'drawing') return;
      if (releaseOutcome(held) === 'fire') fire();
      else {
        resetAim();
        setPhase('ready');
      }
    },
    onCancel() {
      if (phase !== 'drawing') return;
      resetAim();
      setPhase('ready');
    },
  });

  // ---- loop ----
  const stop = startLoop((dt) => {
    time += dt;
    reloadT += dt;
    cutT += dt;
    if (phase === 'ready') bowSlide = reloadSlide(reloadT);
    else if (phase === 'drawing') bowSlide = Math.max(0, bowSlide - dt / BOW_OUT); // pulling back makes the bow slide away
    else bowSlide = 0;
    phaseT += dt;
    const e = ends[endIdx];
    const w = stage.width;
    const h = stage.height;
    const L = layout(w, h, e.distance);

    windT += dt;
    for (const s of stuck) s.age += dt;
    if (pop) pop.age += dt;

    if (phase === 'banner') {
      if (phaseT >= BANNER_SECS) {
        reloadT = 0;
        setPhase('ready');
        pushHud();
      }
    } else if (phase === 'drawing') {
      held += dt;
      const hs = holdState(held);
      if (hs !== 'drawing' && !wasFull) {
        wasFull = true;
        sfx.tick();
        haptic(12);
      }
      if (!ringBuzzed && ringVisible(held)) {
        ringBuzzed = true;
        haptic(10); // red timer circle appears
      }
      const st = e.sway[arrowIdx].start;
      const tgt = aimTarget(st, anchor, lastP, L.R);
      spring = springStep(spring, { x: clampAim(tgt.x), y: clampAim(tgt.y) }, dt);
      if (hs === 'timeout') fire();
    } else if (phase === 'flying') {
      if (phaseT >= flightDur) land();
    } else if (phase === 'landed') {
      if (!landSfx && phaseT > 0.12) {
        landSfx = true;
        const sc = scoreShot(impact);
        if (sc.ring >= 9) sfx.great();
        else if (sc.ring >= 6) sfx.good();
        else sfx.bad();
      }
      if (phaseT >= HOLD_SECS) advance();
    }

    const view: View = {
      w,
      h,
      t: time,
      particles,
      camImpact: phase === 'flying' || phase === 'landed' ? impact : { x: 0, y: 0 },
      camP: phase === 'flying' ? Math.min(1, phaseT / flightDur) : phase === 'landed' ? 1 : 0,
      bowSlide,
      cutFlash: Math.max(0, 1 - cutT / CUT_FLASH_SECS),
      end: ends[endIdx],
      wind: curWind(),
      prevWind,
      windT,
      arrowIdx,
      phase,
      phaseT,
      draw: drawFrac(held),
      full: ringVisible(held),
      aimElapsed: aimElapsed(held),
      aim: phase === 'drawing' ? currentAim() : { x: 0, y: 0 },
      reticleAlpha: reticleAlpha(phase, held),
      stuck,
      flight: phase === 'flying' ? { p: Math.min(1, phaseT / flightDur), impact } : null,
      pop,
      total,
      hint,
    };
    render(stage.ctx, view);
  });

  resetAim();
  pushHud();

  return () => {
    stop();
    detach();
    stage.destroy();
    el.style.userSelect = prevSelect;
  };
}

const archery: GameModule = { id: 'archery', mount };
export default archery;
