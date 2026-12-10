/** Deterministic randomness. All daily content derives from these helpers. */

/** Today's puzzle date as YYYY-MM-DD in UTC (everyone worldwide shares a day). */
export function todayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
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
