import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { theme } from '../../core/theme';
import {
  AIM_GAIN,
  AIM_LIMIT,
  AIM_START,
  DARTS_PER_ROUND,
  ROUNDS,
  TOTAL_DARTS,
  flickVelocity,
  genSetup,
  isTap,
  resolveThrow,
  scorePoint,
  swayOffset,
} from './sim';
import type { DartScore, Sample, Vec } from './sim';
import { BANNER_SECS, CLEAR_SECS, DART_COLORS, END_SECS, LANDED_SECS, THROW_SECS, handTip, layout, render, toScreen } from './render';
import type { Phase, Pop, StuckDart, View } from './render';

/** Upward flick speed (play widths/s) that starts locking the aim. */
const LOCK_SPEED = 1.1;
/** Aim is restored from this far back when a flick is detected (ms). */
const LOCK_LAG = 110;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function mount(el: HTMLElement, ctx: GameContext): () => void {
  const stage = createStage(el);
  const prevSelect = el.style.userSelect;
  el.style.userSelect = 'none';
  const setup = genSetup(ctx.seed);

  let phase: Phase = 'banner';
  let phaseT = 0;
  let time = 0;
  let dartIdx = 0; // 0..8 (the one being thrown / about to be thrown)
  let total = 0;
  let trebles = 0;
  let best: DartScore | null = null;
  let stuck: StuckDart[] = [];
  let stuckAlpha = 1;
  let pops: Pop[] = [];
  let hint = true;
  let finished = false;
  let shake = 0;
  let shakeAmp = 0;
  let shakeT = 99;

  // aiming state
  let press: Vec = { x: 0, y: 0 };
  let finger: Vec = { x: 0, y: 0 };
  let base: Vec = { ...AIM_START }; // reticle before sway (mm)
  let held = 0;
  let flicking = false;
  let samples: Sample[] = [];
  let aimHist: { t: number; a: Vec }[] = [];
  // flight state
  let from: Vec = { x: 0, y: 0 };
  let to: Vec = { x: 0, y: 0 };
  let impact: Vec = { x: 0, y: 0 };
  let landed: DartScore | null = null;

  const round = () => Math.min(ROUNDS - 1, Math.floor(dartIdx / DARTS_PER_ROUND));
  const inRound = () => dartIdx % DARTS_PER_ROUND;
  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
  };
  const pushHud = () => {
    ctx.onHud({ score: String(total), status: `Round ${round() + 1} · Dart ${inRound() + 1}/${DARTS_PER_ROUND}` });
  };

  const curAim = (): Vec => {
    const s = swayOffset(setup.sway[dartIdx], held);
    return { x: base.x + s.x, y: base.y + s.y };
  };

  const resetAim = () => {
    base = { ...AIM_START };
    held = 0;
    flicking = false;
    samples = [];
    aimHist = [];
  };

  const throwDart = (up: number, side: number) => {
    const L = layout(stage.width, stage.height);
    impact = resolveThrow(curAim(), up, side, setup.drift[round()]);
    from = handTip(L, finger);
    to = toScreen(L, impact);
    hint = false;
    setPhase('flying');
    sfx.whoosh();
    haptic(8);
  };

  const land = () => {
    const sc = scorePoint(impact);
    landed = sc;
    total += sc.points;
    if (sc.ring === 'treble') trebles++;
    if (!best || sc.points > best.points) best = sc;
    const L = layout(stage.width, stage.height);
    stuck.push({ p: impact, tilt: setup.sway[dartIdx].tilt, color: DART_COLORS[inRound()], age: 0 });
    const big = sc.ring === 'treble' || sc.ring === 'bull' || sc.ring === 'double';
    const col = sc.ring === 'bull' ? theme.color.sun : sc.ring === 'treble' ? theme.color.coral : sc.ring === 'double' ? theme.color.teal : sc.ring === 'miss' ? theme.color.sky : theme.color.surface;
    pops.push({ text: sc.pop, color: col, p: toScreen(L, impact), age: 0, big });
    shakeAmp = sc.ring === 'bull' || sc.ring === 'treble' ? 5 : 3;
    shakeT = 0;
    sfx.hit();
    haptic(
      sc.ring === 'miss' ? [15, 50, 15] : sc.ring === 'bull' ? [20, 40, 30] : sc.ring === 'treble' ? [18, 30, 18] : sc.ring === 'double' ? 16 : 10,
    );
    setPhase('landed');
    pushHud();
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    sfx.done();
    const b = best;
    const bestCode = b && b.points > 0 ? b.code : 'Miss';
    ctx.onFinish(total, {
      summary: `${total} pts · best: ${bestCode}`,
      stats: [
        { label: 'Total', value: String(total) },
        { label: 'Best dart', value: `${bestCode} (${b ? b.points : 0})` },
        { label: 'Trebles', value: String(trebles) },
      ],
    });
  };

  const afterLanded = () => {
    dartIdx++;
    if (dartIdx >= TOTAL_DARTS) {
      dartIdx = TOTAL_DARTS - 1;
      setPhase('end');
      const b = best as DartScore | null;
      if (b && b.points >= 40) sfx.great();
      return;
    }
    resetAim();
    if (dartIdx % DARTS_PER_ROUND === 0) {
      setPhase('clearing');
      return;
    }
    setPhase('ready');
    pushHud();
  };

  // ---- input ----
  const detach = attachDrag(stage.canvas, {
    onDown(p) {
      if (phase !== 'ready') return;
      const L = layout(stage.width, stage.height);
      if (p.y < L.pressMinY) return;
      press = { x: p.x, y: p.y };
      finger = { x: p.x, y: p.y };
      resetAim();
      samples = [{ x: p.x, y: p.y, t: p.t }];
      aimHist = [{ t: p.t, a: { ...base } }];
      setPhase('aiming');
      haptic(6);
    },
    onMove(p) {
      if (phase !== 'aiming') return;
      const L = layout(stage.width, stage.height);
      finger = { x: p.x, y: p.y };
      samples.push({ x: p.x, y: p.y, t: p.t });
      while (samples.length > 2 && p.t - samples[0].t > 300) samples.shift();
      if (flicking) return;
      const v = flickVelocity(samples, 70);
      const up = -v.y / L.pw;
      if (up > LOCK_SPEED && up > Math.abs(v.x / L.pw) * 1.2) {
        // a flick began: freeze the reticle where it was just before the finger took off
        flicking = true;
        let a = aimHist[0].a;
        for (const h of aimHist) if (p.t - h.t >= LOCK_LAG) a = h.a;
        base = { ...a };
        return;
      }
      base = {
        x: clamp(AIM_START.x + ((p.x - press.x) / L.s) * AIM_GAIN, -AIM_LIMIT, AIM_LIMIT),
        y: clamp(AIM_START.y - ((p.y - press.y) / L.s) * AIM_GAIN, -AIM_LIMIT, AIM_LIMIT),
      };
      aimHist.push({ t: p.t, a: { ...base } });
      while (aimHist.length > 2 && p.t - aimHist[0].t > 400) aimHist.shift();
    },
    onUp(p) {
      if (phase !== 'aiming') return;
      const L = layout(stage.width, stage.height);
      finger = { x: p.x, y: p.y };
      samples.push({ x: p.x, y: p.y, t: p.t });
      const v = flickVelocity(samples, 100);
      const up = Math.max(0, -v.y / L.pw);
      const side = v.x / L.pw;
      if (isTap(held, up)) {
        resetAim();
        setPhase('ready');
        return;
      }
      throwDart(up, side);
    },
    onCancel() {
      if (phase !== 'aiming') return;
      resetAim();
      setPhase('ready');
    },
  });

  // ---- loop ----
  const stop = startLoop((dt) => {
    time += dt;
    phaseT += dt;
    shakeT += dt;
    const L = layout(stage.width, stage.height);
    for (const s of stuck) s.age += dt;
    for (const p of pops) p.age += dt;
    pops = pops.filter((p) => p.age < 1);
    shake = shakeAmp * Math.exp(-shakeT * 9) * Math.sin(shakeT * 55);

    if (phase === 'banner') {
      if (phaseT >= BANNER_SECS) {
        setPhase('ready');
        pushHud();
      }
    } else if (phase === 'aiming') {
      held += dt;
    } else if (phase === 'flying') {
      if (phaseT >= THROW_SECS) land();
    } else if (phase === 'landed') {
      if (landed && phaseT > 0.1) {
        const sc = landed;
        landed = null;
        if (sc.ring === 'bull' || sc.ring === 'treble') sfx.great();
        else if (sc.ring === 'double' || sc.points >= 20) sfx.good();
        else if (sc.ring === 'miss') sfx.bad();
      }
      if (phaseT >= LANDED_SECS) afterLanded();
    } else if (phase === 'clearing') {
      stuckAlpha = Math.max(0, 1 - phaseT / CLEAR_SECS);
      if (phaseT >= CLEAR_SECS) {
        stuck = [];
        stuckAlpha = 1;
        setPhase('banner');
        pushHud();
      }
    } else if (phase === 'end') {
      if (phaseT >= END_SECS) finish();
    }

    let hand: Vec | null = null;
    if (phase === 'ready' || phase === 'banner' || phase === 'clearing') hand = L.rest;
    else if (phase === 'aiming') hand = handTip(L, finger);
    const bestCode = best && (best as DartScore).points > 0 ? (best as DartScore).code : 'Miss';

    const view: View = {
      L,
      t: time,
      phase,
      phaseT,
      round: round(),
      dartInRound: inRound(),
      total,
      stuck,
      stuckAlpha,
      shake,
      hand,
      handColor: DART_COLORS[inRound()],
      reticle: phase === 'aiming' ? curAim() : null,
      held,
      flying: phase === 'flying' ? { p: phaseT / THROW_SECS, from, to, color: DART_COLORS[inRound()] } : null,
      pops,
      drift: setup.drift[round()],
      end: phase === 'end' ? { total, best: bestCode, trebles } : null,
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

const darts: GameModule = { id: 'darts', mount };
export default darts;
