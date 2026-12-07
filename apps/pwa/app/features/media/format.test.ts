import { describe, expect, it } from 'vitest';

import { formatDimensions, formatFileSize } from './format';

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
