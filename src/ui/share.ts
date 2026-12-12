/** Share text for the daily result + native share / clipboard fallback. */
import { rankTitle } from './ranks';

export interface ShareRow {
  emoji: string;
  name: string;
  /** Formatted raw score, e.g. "11,300", "26 / 30", "4 strokes"; null if not played. */
  score: string | null;
}

export interface ShareInput {
  dayNum: number;
  /** Overrides "#N", e.g. "#10 · replay 2". */
  label?: string;
  /** Pigeon Score, 0–100. */
  overall: number;
  streak: number;
  rows: ShareRow[];
  url: string;
}

/**
 * Clean, chat-friendly share card: title, Pigeon Score (+ rank title, streak), then each
 * game's actual score. No percentages and no emoji bars.
 *
 *   Daily Pigeon #12 🐦
 *   Pigeon Score 86 · Rooftop Regular
 *   🔥 4-day streak
 *
 *   🔤 Word Hunt: 11,300
 *   ⛳ Mini Golf: 4 strokes
 *   🏹 Archery: 26 / 30
 *
 *   https://…
 */
export function buildShareText({ dayNum, label, overall, streak, rows, url }: ShareInput): string {
  const score = Math.round(overall);
  const lines = [`Daily Pigeon ${label ?? `#${dayNum}`} 🐦`, `Pigeon Score ${score} · ${rankTitle(overall).title}`];
  if (streak > 1) lines.push(`🔥 ${streak}-day streak`);
  lines.push('', ...rows.map((r) => `${r.emoji} ${r.name}: ${r.score ?? '—'}`));
  if (url) lines.push('', url);
  return lines.join('\n');
}

export function siteUrl(): string {
  try {
    return location.origin + location.pathname;
  } catch {
    return '';
  }
}

function prefersNativeShare(): boolean {
  try {
    return typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Native share sheet on touch devices; otherwise (or if it fails) copy to the clipboard. */
export async function shareText(text: string): Promise<ShareOutcome> {
  if (prefersNativeShare()) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return legacyCopy(text) ? 'copied' : 'failed';
  }
}
