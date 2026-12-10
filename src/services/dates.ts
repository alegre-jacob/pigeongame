/** Small UTC date helpers for YYYY-MM-DD day keys. */
const DAY_MS = 86_400_000;

export function addDays(day: string, delta: number): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + delta * DAY_MS).toISOString().slice(0, 10);
}

/** Milliseconds until the next UTC midnight (when the next puzzle unlocks). */
export function msToNextUtcMidnight(now: number = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return next - now;
}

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
