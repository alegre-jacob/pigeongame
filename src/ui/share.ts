/** Share text for the daily result + native share / clipboard fallback. */
import { overallPercentile } from '../core/rank';
import { beatPct } from './ranks';

export interface ShareRow {
  emoji: string;
  name: string;
  percentile: number;
}

export interface ShareInput {
  dayNum: number;
  /** Overrides "#N", e.g. "#10 · replay 2". */
  label?: string;
  overall: number;
  streak: number;
  rows: ShareRow[];
  url: string;
}

const BAR_LEN = 10;

/** 10-square emoji bar; colour reflects how well you did. */
export function emojiBar(percentile: number): string {
  const filled = Math.max(0, Math.min(BAR_LEN, Math.round(percentile / 10)));
  const sq = percentile >= 67 ? '🟩' : percentile >= 34 ? '🟨' : '🟧';
  return sq.repeat(filled) + '⬜'.repeat(BAR_LEN - filled);
}

export function buildShareText({ dayNum, label, overall, streak, rows, url }: ShareInput): string {
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  const lines = [
    `🐦 Daily Pigeon ${label ?? `#${dayNum}`} · Better than ${beatPct(overallPercentile(overall))}% of players`,
    ...rows.map((r) => `${r.emoji} ${r.name.padEnd(width)} ${emojiBar(r.percentile)} ${beatPct(r.percentile)}%`),
    `Pigeon Score ${Math.round(overall)}${streak > 0 ? ` · 🔥${streak}` : ''}`,
  ];
  if (url) lines.push(url);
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
