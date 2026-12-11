import { mulberry32, type Rng } from '../../core/seed';
import { ROLL_DECEL, ballById, createWorld, settle, shoot, speedToPower, type World } from './physics';
import { callPocket, initTurn, resolveShot, type TurnState } from './rules';
import { findShots, generateTable, type TableLayout } from './table';

export interface BotOptions {
  /** aim error, degrees (gaussian sd) */
  aimSdDeg: number;
  /** relative power error (gaussian sd) */
  powerSd: number;
}

function gauss(rng: Rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

export function worldFromLayout(t: TableLayout): World {
  return createWorld(t.cue, t.balls);
}

/** Play one whole turn with a simple "easiest shot + aim noise" bot. */
export function botTurn(layout: TableLayout, rng: Rng, opt: BotOptions): TurnState {
  const world = worldFromLayout(layout);
  let st = initTurn(layout.group, layout.own);
  for (let n = 0; n < 20 && st.phase !== 'over'; n++) {
    const cue = world.balls[0];
    const live = world.balls.filter((b) => !b.pocketed && b.id !== 0).map((b) => ({ id: b.id, x: b.x, y: b.y }));
    const targets = st.phase === 'eight' ? [8] : st.remaining;
    const opts = findShots({ cue, balls: live, targets });
    let angle: number;
    let power: number;
    if (opts.length) {
      const o = opts[0];
      angle = o.angle;
      // speed the object ball needs to roll in, then the cue speed needed to deliver it (cut loses speed, slide costs ~)
      const vImp = (Math.sqrt(2 * ROLL_DECEL * o.dObj) + 45) / Math.max(0.45, Math.cos(o.cut));
      const v = Math.sqrt(vImp * vImp + 2 * ROLL_DECEL * o.dCue) + 35;
      power = speedToPower(v);
      if (st.phase === 'eight') st = callPocket(st, o.pocket);
    } else {
      // no clean pot: at least hit the nearest legal ball softly
      const cand = live.filter((b) => targets.includes(b.id)).sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y))[0];
      angle = Math.atan2(cand.y - cue.y, cand.x - cue.x);
      power = 0.45;
      if (st.phase === 'eight') st = callPocket(st, 0);
    }
    angle += (gauss(rng) * opt.aimSdDeg * Math.PI) / 180;
    power = Math.max(0.1, Math.min(1, power * (1 + gauss(rng) * opt.powerSd)));
    shoot(world, angle, power);
    settle(world);
    st = resolveShot(st, { firstContact: world.shot.firstContact, pocketed: world.shot.pocketed.slice(), cuePocketed: !!ballById(world, 0)?.pocketed }).state;
  }
  return st;
}

export function monteCarlo(seeds: number[], opt: BotOptions) {
  const scores = seeds.map((s) => botTurn(generateTable(s), mulberry32(s ^ 0xabcdef), opt).score);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const sd = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length);
  return { mean, sd, scores };
}

