import { describe, expect, it } from 'vitest';

import type { Actor, Assignment } from '../access/types';
import {
  canManageSiteSettings,
  contrastRatio,
  DEFAULT_HEADER_COLOR,
  normalizeHexColor,
  readableTextColor,
} from './rules';

const WHITE = '#ffffff';
const BLACK = '#000000';

describe('normalizeHexColor', () => {
  it.each([
    ['#abc', '#aabbcc'],
    ['#ABC', '#aabbcc'],
    ['#AABBCC', '#aabbcc'],
    ['#aabbcc', '#aabbcc'],
    ['#000', '#000000'],
    ['#FfF', '#ffffff'],
  ])('turns %s into %s', (input, expected) => {
    expect(normalizeHexColor(input)).toBe(expected);
  });

  it.each([
    'abc',
    'aabbcc',
    '#abcd',
    '#aabbccdd',
    '#ab',
    '#12345g',
    '#',
    'rgb(0,0,0)',
    'red',
    ' #fff',
    '#fff ',
    '',
  ])('refuses %j', (input) => {
    expect(normalizeHexColor(input)).toBeNull();
  });
});

describe('DEFAULT_HEADER_COLOR', () => {
  it('is a stored colour, with white text on it', () => {
    expect(normalizeHexColor(DEFAULT_HEADER_COLOR)).toBe(DEFAULT_HEADER_COLOR);
    expect(readableTextColor(DEFAULT_HEADER_COLOR)).toBe(WHITE);
  });
});

describe('contrastRatio', () => {
  it('is 21 between black and white, whichever comes first, and 1 for the same colour', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 5);
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});

describe('readableTextColor', () => {
  it.each([
    ['black', '#000000'],
    ['dark blue', '#000080'],
    ['dark red', '#8b0000'],
    ['dark green', '#064e3b'],
    ['near black', '#18181b'],
  ])('puts white on %s', (_name, background) => {
    expect(readableTextColor(background)).toBe(WHITE);
  });

  it.each([
    ['white', '#ffffff'],
    ['yellow', '#ffff00'],
    ['light grey', '#eeeeee'],
    ['light blue', '#add8e6'],
    ['orange', '#ffa500'],
  ])('puts black on %s', (_name, background) => {
    expect(readableTextColor(background)).toBe(BLACK);
  });

  it('picks the side with the higher contrast for the greys in the middle', () => {
    // The switch is at a relative luminance of about 0.179: #777777 is just above it (black has
    // the higher contrast, 4.69 against 4.48), #595959 is well below it.
    expect(readableTextColor('#777777')).toBe(BLACK);
    expect(readableTextColor('#595959')).toBe(WHITE);
  });

  it('reads the short form and any case', () => {
    expect(readableTextColor('#FFF')).toBe(BLACK);
    expect(readableTextColor('#000')).toBe(WHITE);
    expect(readableTextColor('#FFFF00')).toBe(BLACK);
  });

  it('never picks the side with the lower contrast, and always reaches 4.5, over the whole range', () => {
    // A grid of the colour cube, with both corners of every channel.
    const levels = [...Array.from({ length: 17 }, (_, i) => i * 15), 255];
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    for (const r of levels) {
      for (const g of levels) {
        for (const b of levels) {
          const background = `#${hex(r)}${hex(g)}${hex(b)}`;
          const text = readableTextColor(background);
          const other = text === WHITE ? BLACK : WHITE;
          const ratio = contrastRatio(background, text);
          expect(ratio, background).toBeGreaterThanOrEqual(contrastRatio(background, other));
          expect(ratio, background).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('refuses a value that is not a colour, instead of guessing', () => {
    expect(() => readableTextColor('red')).toThrow(RangeError);
    expect(() => readableTextColor('')).toThrow(RangeError);
    expect(() => readableTextColor('#12345g')).toThrow(RangeError);
  });
});

describe('canManageSiteSettings', () => {
  const actor = (...assignments: Assignment[]): Actor => ({ userId: 'someone', assignments });
  const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
    role,
    scopeId,
  });

  it('lets a global admin change the settings', () => {
    expect(canManageSiteSettings(actor(on('admin')))).toBe(true);
  });

  it.each(['manager', 'editor', 'member'] as const)(
    'refuses a %s, global or on a scope',
    (role) => {
      expect(canManageSiteSettings(actor(on(role)))).toBe(false);
      expect(canManageSiteSettings(actor(on(role, 'scope-1')))).toBe(false);
    },
  );

  it('refuses an account with no role, and an admin limited to a scope', () => {
    expect(canManageSiteSettings(actor())).toBe(false);
    expect(canManageSiteSettings(actor(on('admin', 'scope-1')))).toBe(false);
  });

  it('lets an admin who also holds other roles change the settings', () => {
    expect(canManageSiteSettings(actor(on('editor', 'scope-1'), on('admin')))).toBe(true);
  });
});
