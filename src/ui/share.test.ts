import { describe, expect, it } from 'vitest';
import { buildShareText, emojiBar } from './share';
import { rankTitle } from './ranks';

describe('share text', () => {
  it('formats the daily card', () => {
    const text = buildShareText({
      dayNum: 12,
      overall: 86.4,
      streak: 4,
      url: 'https://example.com/',
      rows: [
        { emoji: '🔤', name: 'Word Hunt', percentile: 91.5 },
        { emoji: '⛳', name: 'Mini Golf', percentile: 62.2 },
        { emoji: '🏹', name: 'Archery', percentile: 94.1 },
      ],
    });
    expect(text.split('\n')).toEqual([
      '🐦 Daily Pigeon #12 — Top 14%',
      '🔤 Word Hunt 🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜ Top 9%',
      '⛳ Mini Golf 🟨🟨🟨🟨🟨🟨⬜⬜⬜⬜ Top 38%',
      '🏹 Archery   🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜ Top 6%',
      'Pigeon Score 86 · 🔥4',
      'https://example.com/',
    ]);
  });

  it('omits the flame with no streak and clamps bars', () => {
    const text = buildShareText({ dayNum: 1, overall: 3, streak: 0, url: '', rows: [{ emoji: '🏹', name: 'Archery', percentile: 0 }] });
    expect(text).toContain('Pigeon Score 3');
    expect(text).not.toContain('🔥');
    expect(text.split('\n')).toHaveLength(3);
    expect(emojiBar(0)).toBe('⬜'.repeat(10));
    expect(emojiBar(100)).toBe('🟩'.repeat(10));
    expect(emojiBar(150)).toBe('🟩'.repeat(10));
    expect(emojiBar(20)).toBe('🟧🟧' + '⬜'.repeat(8));
  });

  it('caps Top label at 1% and picks rank titles', () => {
    expect(buildShareText({ dayNum: 1, overall: 99.9, streak: 1, url: '', rows: [] })).toContain('Top 1%');
    expect(rankTitle(97).title).toBe('Golden Pigeon');
    expect(rankTitle(10).title).toBe('Fledgling');
    expect(rankTitle(55).title).toBe('Plaza Strutter');
  });
});
