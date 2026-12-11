/** Deterministic randomness. All daily content derives from these helpers. */

/** The puzzle day rolls over at midnight in this zone (Pacific, PST/PDT). Everyone worldwide shares it. */
export const PUZZLE_TZ = 'America/Los_Angeles';

let partsFmt: Intl.DateTimeFormat | null = null;
/** Wall-clock parts of an instant in PUZZLE_TZ. */
function tzParts(ms: number) {
  partsFmt ??= new Intl.DateTimeFormat('en-US', {
    timeZone: PUZZLE_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const { type, value } of partsFmt.formatToParts(ms)) if (type !== 'literal') p[type] = Number(value);
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Today's puzzle date as YYYY-MM-DD in Pacific time (the day starts at 12:00 am PT). */
export function todayKey(now: Date = new Date()): string {
  const p = tzParts(now.getTime());
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Milliseconds until the next puzzle rollover (next midnight Pacific), DST-aware. */
export function msToNextReset(now: number = Date.now()): number {
  const p = tzParts(now);
  // Wall-clock "next midnight" expressed as if it were UTC, then shifted by the zone's current offset.
  const wallNow = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offset = wallNow - Math.floor(now / 1000) * 1000; // zone offset (e.g. -8h)
  let next = Date.UTC(p.year, p.month - 1, p.day + 1) - offset;
  // If a DST change happens tonight the offset at midnight differs by an hour: correct once.
  const q = tzParts(next);
  if (q.hour !== 0) next -= (q.hour > 12 ? q.hour - 24 : q.hour) * 3_600_000;
  return Math.max(0, next - now);
}

/** Days since launch epoch; used for "Daily Pigeon #N". */
export const EPOCH = '2026-12-01';
export function dayNumber(day: string = todayKey()): number {
  const ms = Date.parse(day + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z');
  return Math.floor(ms / 86_400_000) + 1;
}

/** FNV-1a string hash → uint32. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seed for a specific game on a specific day. */
export function gameSeed(day: string, gameId: string): number {
  return hashString(`${day}:${gameId}`);
}

export type Rng = () => number;

/** mulberry32: small, fast, good-enough PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randInt = (rng: Rng, min: number, maxInclusive: number) =>
  min + Math.floor(rng() * (maxInclusive - min + 1));

export const randRange = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
