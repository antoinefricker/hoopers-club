import { describe, expect, it } from 'vitest';

import { figureText, isFigure } from './figures';

describe('figureText', () => {
  it('uses the singular for zero and one, and the plural above', () => {
    expect(figureText('pages', 0)).toBe('0 page');
    expect(figureText('pages', 1)).toBe('1 page');
    expect(figureText('posts', 12)).toBe('12 articles');
    expect(figureText('invitations', 2)).toBe('2 invitations en attente');
  });

  it('groups the thousands the French way', () => {
    expect(figureText('media', 1234).replace(/\s/g, ' ')).toBe('1 234 médias');
  });
});

describe('isFigure', () => {
  it('tells the cards that have a figure from the others', () => {
    expect(isFigure('users')).toBe(true);
    expect(isFigure('taxonomy')).toBe(false);
  });
});
