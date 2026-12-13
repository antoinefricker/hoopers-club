import { describe, expect, it } from 'vitest';

import { formatDimensions, formatFileSize, truncateAtWord } from './format';

describe('formatFileSize', () => {
  it.each([
    [0, '0 o'],
    [999, '999 o'],
    [1024, '1 Ko'],
    [1536, '1,5 Ko'],
    [250 * 1024, '250 Ko'],
    [1024 * 1024, '1 Mo'],
    [Math.round(2.34 * 1024 * 1024), '2,3 Mo'],
    [10 * 1024 * 1024, '10 Mo'],
  ])('writes %i bytes as %s', (bytes, expected) => {
    expect(formatFileSize(bytes).replace(/\s/g, ' ')).toBe(expected);
  });
});

describe('formatDimensions', () => {
  it('writes width by height in pixels', () => {
    expect(formatDimensions(1600, 900).replace(/\s/g, ' ')).toBe('1600 × 900 px');
  });
});

describe('truncateAtWord', () => {
  it('returns a text that fits as it is', () => {
    expect(truncateAtWord('Les joueurs du tournoi', 180)).toBe('Les joueurs du tournoi');
    expect(truncateAtWord('a'.repeat(180), 180)).toBe('a'.repeat(180));
  });

  it('cuts after the word the limit falls in, and adds an ellipsis', () => {
    // The limit (10) falls inside "tournoi": the word is kept whole.
    expect(truncateAtWord('Les joueurs du tournoi de printemps', 10)).toBe('Les joueurs…');
    expect(truncateAtWord('Les joueurs du tournoi de printemps', 15)).toBe(
      'Les joueurs du tournoi…',
    );
  });

  it('cuts at the limit when it falls right after a word', () => {
    expect(truncateAtWord('Les joueurs du tournoi', 3)).toBe('Les…');
    expect(truncateAtWord('Les joueurs du tournoi', 11)).toBe('Les joueurs…');
  });

  it('keeps a text whose last word is the one the limit falls in, without an ellipsis', () => {
    expect(truncateAtWord('Les joueurs du tournoi', 18)).toBe('Les joueurs du tournoi');
  });

  it('does not leave spaces before the ellipsis', () => {
    expect(truncateAtWord('Les   joueurs   du tournoi', 4)).toBe('Les…');
  });

  it('counts 180 characters by default', () => {
    const text = `${'mot '.repeat(60)}fin de la phrase`;
    const cut = truncateAtWord(text);

    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeGreaterThanOrEqual(180);
    expect(cut.length).toBeLessThanOrEqual(184);
  });
});
