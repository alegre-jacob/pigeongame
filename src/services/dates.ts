/** Small helpers for YYYY-MM-DD day keys (calendar arithmetic only; the key itself comes from todayKey). */
const DAY_MS = 86_400_000;

export function addDays(day: string, delta: number): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + delta * DAY_MS).toISOString().slice(0, 10);
}

/** Milliseconds until the next puzzle unlocks (midnight Pacific). */
export { msToNextReset } from '../core/seed';

/** "Wednesday, December 10" for a day key, rendered in UTC so it matches the puzzle day. */
export function prettyDay(day: string): string {
  try {
    return new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return day;
  }
}
