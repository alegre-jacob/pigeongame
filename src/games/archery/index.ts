import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import {
  AIM_GAIN,
  ARROWS_PER_END,
  ENDS,
  MIN_DRAW,
  computeDraw,
  flightTime,
  genConditions,
  impactPoint,
  scoreShot,
  swayOffset,
  windGlyph,
} from './sim';
import type { Vec } from './sim';
import { BANNER_SECS, layout, makeParticles, render } from './render';
import type { Phase, StuckArrow, View } from './render';

const AIM_LIMIT = 1.7; // tu, keeps the reticle on-screen-ish
const LAND_HOLD = 1.0;
const LAND_HOLD_END = 1.7;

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
  const endScores = [0, 0, 0];
  let stuck: StuckArrow[] = [];
  let pop: StuckArrow | null = null;
  let hint = true;
  let finished = false;

  // drawing state
  let pressX = 0;
  let pressY = 0;
  let draw = 0;
  let latched = false;
  let tDraw = 0;
  let tFull = 0;
  let targetPx: Vec = { x: 0, y: 0 }; // finger-derived reticle offset (screen px, y down)
  let reticleTu: Vec = { x: 0, y: 0 }; // smoothed, y up
  // flight state
  let flightDur = 0.8;
  let impact: Vec = { x: 0, y: 0 };
  let landSfx = false;

  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
  };

  const pushHud = () => {
    const e = ends[endIdx];
    ctx.onHud({
      score: `${total} pts`,
      status: `End ${endIdx + 1} / ${ENDS} · Arrow ${Math.min(arrowIdx + 1, ARROWS_PER_END)} / ${ARROWS_PER_END} · Wind ${e.wind.mph} mph ${windGlyph(e.wind.angle)}`,
    });
  };

  const resetAim = () => {
    draw = 0;
    latched = false;
    tDraw = 0;
    tFull = 0;
    targetPx = { x: 0, y: 0 };
    reticleTu = { x: 0, y: 0 };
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
    const s = swayOffset(ends[endIdx].sway[arrowIdx] ?? ends[endIdx].sway[0], tDraw, tFull);
    return { x: reticleTu.x + s.x, y: reticleTu.y + s.y };
  };

  const fire = () => {
    const e = ends[endIdx];
    impact = impactPoint(currentAim(), draw, e.distance, e.wind);
    flightDur = flightTime(e.distance, draw);
    hint = false;
    landSfx = false;
    setPhase('flying');
    sfx.whoosh();
    haptic(8);
  };

  const land = () => {
    const sc = scoreShot(impact);
    total += sc.ring;
    endScores[endIdx] += sc.ring;
    if (sc.ring === 10) tens++;
    const arrow: StuckArrow = { x: impact.x, y: impact.y, ring: sc.ring, age: 0 };
    if (sc.ring > 0) stuck.push(arrow);
    pop = { ...arrow };
    sfx.hit();
    haptic(sc.ring >= 9 ? 20 : 10);
    setPhase('landed');
    pushHud();
  };

  const advance = () => {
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
      return;
    }
    resetAim();
    setPhase('ready');
    pushHud();
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    setPhase('finished');
    sfx.done();
    ctx.onFinish(total, {
      summary: `${total} pts · ${tens} ${tens === 1 ? 'ten' : 'tens'}`,
      stats: [
        { label: 'End 1', value: String(endScores[0]) },
        { label: 'End 2', value: String(endScores[1]) },
        { label: 'End 3', value: String(endScores[2]) },
        { label: 'Tens', value: String(tens) },
      ],
    });
  };

  // ---- input ----
  const detach = attachDrag(stage.canvas, {
    onDown(p) {
      if (phase !== 'ready') return;
      pressX = p.x;
      pressY = p.y;
      resetAim();
      setPhase('drawing');
    },
    onMove(p) {
      if (phase !== 'drawing') return;
      const dx = p.x - pressX;
      const dy = p.y - pressY;
      const was = latched;
      const d = computeDraw(dy, latched);
      draw = d.draw;
      latched = d.latched;
      if (latched && !was) {
        sfx.tick();
        haptic(12);
      } else if (!latched && was) tFull = 0;
      targetPx = { x: dx * AIM_GAIN, y: latched ? (dy - 120) * AIM_GAIN : 0 };
    },
    onUp() {
      if (phase !== 'drawing') return;
      if (draw >= MIN_DRAW) fire();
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
    phaseT += dt;
    const e = ends[endIdx];
    const w = stage.width;
    const h = stage.height;
    const L = layout(w, h, e.distance);

    for (const s of stuck) s.age += dt;
    if (pop) pop.age += dt;

    if (phase === 'banner') {
      if (phaseT >= BANNER_SECS) {
        setPhase('ready');
        pushHud();
      }
    } else if (phase === 'drawing') {
      tDraw += dt;
      if (latched) tFull += dt;
      const k = 1 - Math.exp(-16 * dt);
      const tx = clampAim(targetPx.x / L.R);
      const ty = clampAim(-targetPx.y / L.R);
      reticleTu = { x: reticleTu.x + (tx - reticleTu.x) * k, y: reticleTu.y + (ty - reticleTu.y) * k };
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
      const lastOfEnd = arrowIdx === ARROWS_PER_END - 1;
      if (phaseT >= (lastOfEnd ? LAND_HOLD_END : LAND_HOLD)) advance();
    }

    const view: View = {
      w,
      h,
      t: time,
      particles,
      end: ends[endIdx],
      endIdx,
      arrowIdx,
      phase,
      phaseT,
      draw,
      latched,
      aim: phase === 'drawing' ? currentAim() : { x: 0, y: 0 },
      stuck,
      flight: phase === 'flying' ? { p: Math.min(1, phaseT / flightDur), impact } : null,
      pop,
      total,
      endTotal: arrowIdx === ARROWS_PER_END - 1 ? endScores[endIdx] : null,
      hint,
    };
    render(stage.ctx, view);
  });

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
