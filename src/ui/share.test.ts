import { describe, expect, it } from 'vitest';
import { buildShareText } from './share';
import { flightTier, rankTitle } from './ranks';

describe('share text', () => {
  it('formats the daily card with the Pigeon Score and raw scores only', () => {
    const text = buildShareText({
      dayNum: 12,
      overall: 86.4,
      streak: 4,
      url: 'https://example.com/',
      rows: [
        { emoji: '🔤', name: 'Word Hunt', score: '11,300' },
        { emoji: '⛳', name: 'Mini Golf', score: '4 strokes' },
        { emoji: '🏹', name: 'Archery', score: '26 / 30' },
      ],
    });
    expect(text.split('\n')).toEqual([
      'Daily Pigeon #12 🐦',
      `Pigeon Score 86 · ${rankTitle(86.4).title}`,
      '🔥 4-day streak',
      '',
      '🔤 Word Hunt: 11,300',
      '⛳ Mini Golf: 4 strokes',
      '🏹 Archery: 26 / 30',
      '',
      'https://example.com/',
    ]);
    expect(text).not.toMatch(/%|🟩|🟨|🟧|⬜|Better than/);
  });

  it('omits a 0/1-day streak and the url when absent, dashes unplayed games', () => {
    const text = buildShareText({ dayNum: 1, overall: 3, streak: 1, url: '', rows: [{ emoji: '🏹', name: 'Archery', score: null }] });
    expect(text.split('\n')).toEqual(['Daily Pigeon #1 🐦', `Pigeon Score 3 · ${rankTitle(3).title}`, '', '🏹 Archery: —']);
  });

  it('picks rank titles / tiers', () => {
    expect(flightTier(70)).toBe('teal');
    expect(flightTier(69.9)).toBe('sun');
    expect(flightTier(40)).toBe('sun');
    expect(flightTier(39)).toBe('coral');
    expect(rankTitle(97).title).toBe('Golden Pigeon');
    expect(rankTitle(10).title).toBe('Fledgling');
    expect(rankTitle(55).title).toBe('Plaza Strutter');
  });
});
