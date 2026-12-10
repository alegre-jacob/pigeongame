import { describe, expect, it } from 'vitest';
import { buildShareText, emojiBar } from './share';
import { flightTier, rankTitle } from './ranks';
import { overallPercentile } from '../core/rank';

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
    const better = Math.round(overallPercentile(86.4));
    expect(better).toBeGreaterThan(90); // mean of 3 uniforms is concentrated near 50
    expect(text.split('\n')).toEqual([
      `🐦 Daily Pigeon #12 · Better than ${Math.min(99, better)}% of players`,
      '🔤 Word Hunt 🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜ 92%',
      '⛳ Mini Golf 🟨🟨🟨🟨🟨🟨⬜⬜⬜⬜ 62%',
      '🏹 Archery   🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜ 94%',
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

  it('clamps better-than to 0–99 and picks rank titles / tiers', () => {
    expect(buildShareText({ dayNum: 1, overall: 99.9, streak: 1, url: '', rows: [] })).toContain('Better than 99% of players');
    expect(buildShareText({ dayNum: 1, overall: 0, streak: 1, url: '', rows: [{ emoji: '🏹', name: 'A', percentile: 100 }] })).toContain(
      'Better than 0% of players\n🏹 A ' + '🟩'.repeat(10) + ' 99%',
    );
    expect(flightTier(70)).toBe('teal');
    expect(flightTier(69.9)).toBe('sun');
    expect(flightTier(40)).toBe('sun');
    expect(flightTier(39)).toBe('coral');
    expect(rankTitle(97).title).toBe('Golden Pigeon');
    expect(rankTitle(10).title).toBe('Fledgling');
    expect(rankTitle(55).title).toBe('Plaza Strutter');
  });
});
