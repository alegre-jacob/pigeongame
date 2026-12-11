/**
 * Single-turn rules engine. See DECISIONS in the header of index.ts / report:
 * - The turn continues only while each shot legally pockets >= 1 own ball.
 * - Ends on: no own ball pocketed ('miss'), cue ball pocketed/off table ('scratch'),
 *   first contact not own group ('foul', or 'miss' if nothing was touched), or the 8 early ('early8').
 * - No-rail rule is NOT enforced: a shot that pockets nothing already ends the turn.
 * - Balls pocketed on a fouling/scratching shot still count (they stay down), the turn just ends.
 * - Early 8 = loss: the day's score is 0.
 * - 8 phase: caller must call a pocket; 8 in called pocket with legal contact and no scratch = +1 bonus and the
 *   game ends cleared. Any other 8 outcome loses only the bonus; the turn ends and own balls still count.
 */
import { isOwn, type Group } from './table';

export type Phase = 'group' | 'eight' | 'over';
export type EndReason = 'miss' | 'scratch' | 'foul' | 'early8' | 'wrong8' | 'cleared';
export type EightResult = 'none' | 'cleared' | 'missed' | 'early';

export interface TurnState {
  group: Group;
  groupTotal: number;
  remaining: number[];
  potted: number;
  phase: Phase;
  calledPocket: number | null;
  bonus: number;
  score: number;
  eight: EightResult;
  end: EndReason | null;
  shots: number;
}

export interface ShotReport {
  firstContact: number | null;
  pocketed: { id: number; pocket: number }[];
  cuePocketed: boolean;
}

export interface ShotResult {
  state: TurnState;
  continues: boolean;
  /** short banner text */
  message: string;
}

export const EIGHT_BONUS = 1;

export function initTurn(group: Group, own: number[]): TurnState {
  return { group, groupTotal: own.length, remaining: own.slice(), potted: 0, phase: 'group', calledPocket: null, bonus: 0, score: 0, eight: 'none', end: null, shots: 0 };
}

export const maxScore = (own: number) => own + EIGHT_BONUS;

/** Is hitting ball `id` first a legal first contact right now? (own group, or the 8 once the group is cleared) */
export function isLegalFirstContact(s: TurnState, id: number): boolean {
  return s.phase === 'eight' ? id === 8 : s.remaining.includes(id);
}

export function callPocket(s: TurnState, pocket: number): TurnState {
  return s.phase === 'eight' ? { ...s, calledPocket: pocket } : s;
}

export function resolveShot(prev: TurnState, rep: ShotReport): ShotResult {
  const s: TurnState = { ...prev, remaining: prev.remaining.slice(), shots: prev.shots + 1 };
  const eightIn = rep.pocketed.find((p) => p.id === 8);
  const ownDown = rep.pocketed.filter((p) => prev.remaining.includes(p.id) && isOwn(p.id, prev.group));
  for (const p of ownDown) s.remaining.splice(s.remaining.indexOf(p.id), 1);
  s.potted += ownDown.length;

  const finish = (end: EndReason, message: string): ShotResult => {
    s.end = end;
    s.phase = 'over';
    s.score = s.potted + s.bonus;
    return { state: s, continues: false, message };
  };

  if (prev.phase === 'group' && eightIn) {
    s.eight = 'early';
    s.potted = 0;
    s.bonus = 0;
    return finish('early8', 'Early 8!');
  }

  const legalContact = rep.firstContact !== null && (prev.phase === 'eight' ? rep.firstContact === 8 : prev.remaining.includes(rep.firstContact));

  if (prev.phase === 'eight') {
    if (eightIn) {
      if (!rep.cuePocketed && legalContact && prev.calledPocket === eightIn.pocket) {
        s.bonus = EIGHT_BONUS;
        s.eight = 'cleared';
        return finish('cleared', 'Cleared!');
      }
      s.eight = 'missed';
      return finish(rep.cuePocketed ? 'scratch' : 'wrong8', rep.cuePocketed ? 'Scratch!' : 'Wrong pocket');
    }
    s.eight = 'missed';
    if (rep.cuePocketed) return finish('scratch', 'Scratch!');
    if (!legalContact) return finish(rep.firstContact === null ? 'miss' : 'foul', rep.firstContact === null ? 'Miss' : 'Foul');
    return finish('miss', 'Miss');
  }

  if (rep.cuePocketed) return finish('scratch', 'Scratch!');
  if (!legalContact) return finish(rep.firstContact === null ? 'miss' : 'foul', rep.firstContact === null ? 'Miss' : 'Foul');
  if (ownDown.length === 0) return finish('miss', 'Miss');

  s.score = s.potted + s.bonus;
  if (s.remaining.length === 0) {
    s.phase = 'eight';
    s.calledPocket = null;
    return { state: s, continues: true, message: 'Call your pocket' };
  }
  return { state: s, continues: true, message: ownDown.length > 1 ? 'Double!' : 'Nice!' };
}

export function summaryOf(s: TurnState): string {
  const balls = `${s.score - s.bonus} ball${s.score - s.bonus === 1 ? '' : 's'}`;
  switch (s.end) {
    case 'cleared':
      return `${s.potted} ball${s.potted === 1 ? '' : 's'} · cleared the 8!`;
    case 'early8':
      return 'Sank the 8 early · 0 balls';
    case 'scratch':
      return `${s.potted} of ${s.groupTotal} balls · scratched`;
    case 'foul':
      return `${s.potted} of ${s.groupTotal} balls · foul`;
    case 'wrong8':
      return `${s.potted} of ${s.groupTotal} balls · wrong pocket on the 8`;
    default:
      return s.phase === 'over' && s.potted === s.groupTotal ? `${balls} · missed the 8` : `${s.potted} of ${s.groupTotal} balls`;
  }
}
