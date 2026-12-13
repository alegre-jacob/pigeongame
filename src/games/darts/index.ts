import type { GameContext, GameModule } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { haptic, sfx } from '../../core/audio';
import { DARTS_PER_ROUND, ROUNDS, TOTAL_DARTS, genSetup, isThrow, resolveThrow, scorePoint, swipeVelocity } from './sim';
import type { DartScore, Sample, Vec } from './sim';
import { BANNER_SECS, CLEAR_SECS, DART_COLORS, END_SECS, LANDED_SECS, THROW_SECS, layout, render, toScreen } from './render';
import type { Phase, Pop, StuckDart, View } from './render';

const POP_GREEN = '#3DCB6C';
const POP_RED = '#F2473F';
const POP_WHITE = '#FFFFFF';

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

  // pointer state
  let finger: Vec = { x: 0, y: 0 };
  let downAt: Vec = { x: 0, y: 0 };
  let samples: Sample[] = [];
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

  const throwDart = (v: Vec) => {
    const L = layout(stage.width, stage.height);
    // the dart never moves before the throw: it always leaves from its resting spot
    impact = resolveThrow(L.rest, v, { cx: L.cx, cy: L.cy, s: L.s, H: stage.height });
    from = L.rest;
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
    stuck.push({ p: impact, tilt: setup.tilt[dartIdx], color: DART_COLORS[inRound()], age: 0 });
    const big = sc.ring === 'treble' || sc.ring === 'bull' || sc.ring === 'double';
    // bulls green, trebles and doubles red, everything else white
    const col = sc.ring === 'bull' || sc.ring === 'outer' ? POP_GREEN : sc.ring === 'treble' || sc.ring === 'double' ? POP_RED : POP_WHITE;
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
      // the dart is visible (and grabbable) under the round banner too
      if (phase !== 'ready' && phase !== 'banner') return;
      // swipe from anywhere below the board; the dart itself stays put
      const L = layout(stage.width, stage.height);
      if (p.y < L.pressMinY) return;
      finger = { x: p.x, y: p.y };
      downAt = { x: p.x, y: p.y };
      samples = [{ x: p.x, y: p.y, t: p.t }];
      setPhase('aiming');
      pushHud();
      haptic(6);
    },
    onMove(p) {
      if (phase !== 'aiming') return;
      finger = { x: p.x, y: p.y };
      samples.push({ x: p.x, y: p.y, t: p.t });
      while (samples.length > 2 && p.t - samples[0].t > 400) samples.shift();
    },
    onUp(p) {
      if (phase !== 'aiming') return;
      // the dart is thrown from where it was last seen following the pointer
      samples.push({ x: p.x, y: p.y, t: p.t });
      const v = swipeVelocity(samples);
      if (!isThrow(v, stage.height)) {
        setPhase('ready');
        return;
      }
      throwDart(v);
    },
    onCancel() {
      if (phase !== 'aiming') return;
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
    if (phase === 'ready' || phase === 'banner' || phase === 'clearing' || phase === 'aiming') hand = L.rest;
    const handTilt = phase === 'aiming' ? Math.max(-0.3, Math.min(0.3, (finger.x - downAt.x) / 160)) : 0;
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
      handTilt,
      flying: phase === 'flying' ? { p: phaseT / THROW_SECS, from, to, color: DART_COLORS[inRound()] } : null,
      pops,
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
