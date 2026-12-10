import { describe, expect, it } from 'vitest';

import { SiteError } from './errors';
import {
  headerColorSchema,
  headerTextColorSchema,
  parseSiteSettingsInput,
  SITE_TITLE_MAX_LENGTH,
  siteTitleSchema,
} from './schemas';

const IMAGE = '0d6c4d6e-6f6b-4d7e-9b53-0d3c8e9a7f10';
const OTHER_IMAGE = '7b0a4f5e-1c2d-4e3f-8a9b-1c2d3e4f5a6b';

const valid = {
  title: 'Les Hoopers',
  headerColor: '#18181b',
  headerTextColor: null,
  headerImageId: null,
  headerLogoId: null,
};

describe('siteTitleSchema', () => {
  it('trims the title and collapses the spaces inside it', () => {
    expect(siteTitleSchema.parse('  Les   Hoopers \n de  Paris ')).toBe('Les Hoopers de Paris');
  });

  it('keeps the capitals, accents and punctuation as typed', () => {
    expect(siteTitleSchema.parse('Été — Basket & Co.')).toBe('Été — Basket & Co.');
  });

  it('takes 1 to 80 characters', () => {
    expect(siteTitleSchema.parse('A')).toBe('A');
    expect(siteTitleSchema.parse('é'.repeat(SITE_TITLE_MAX_LENGTH))).toHaveLength(80);

    const tooLong = siteTitleSchema.safeParse('é'.repeat(81));
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe('Le titre ne doit pas dépasser 80 caractères.');
  });

  it('refuses an empty title, spaces only and what is not text, in French', () => {
    for (const input of ['', '   ', '\n\t', undefined, null, 12]) {
      const result = siteTitleSchema.safeParse(input);
      expect(result.success, String(input)).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('Saisissez un titre.');
    }
  });
});

describe('headerColorSchema', () => {
  it.each([
    ['#18181B', '#18181b'],
    ['#abc', '#aabbcc'],
    ['#AbC', '#aabbcc'],
    ['  #FFF  ', '#ffffff'],
  ])('stores %j as %s', (input, stored) => {
    expect(headerColorSchema.parse(input)).toBe(stored);
  });

  it.each(['', 'red', '18181b', '#1818', '#18181b00', '#12345g', 'rgb(1,2,3)', null, 5])(
    'refuses %j, in French',
    (input) => {
      const result = headerColorSchema.safeParse(input);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        'Choisissez une couleur au format #rrggbb, par exemple #18181b.',
      );
    },
  );
});

describe('headerTextColorSchema', () => {
  it.each([
    ['#FFFFFF', '#ffffff'],
    ['#abc', '#aabbcc'],
    ['  #0A0A0A  ', '#0a0a0a'],
  ])('stores %j as %s', (input, stored) => {
    expect(headerTextColorSchema.parse(input)).toBe(stored);
  });

  it('takes null, which is the computed colour', () => {
    expect(headerTextColorSchema.parse(null)).toBeNull();
  });

  it.each(['', '   ', 'white', '#12345', '#12345g', 'rgb(1,2,3)', 5, undefined])(
    'refuses %j, in French',
    (input) => {
      const result = headerTextColorSchema.safeParse(input);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        'Choisissez une couleur de texte au format #rrggbb, par exemple #ffffff.',
      );
    },
  );
});

describe('parseSiteSettingsInput', () => {
  it('returns the five values, cleaned', () => {
    expect(
      parseSiteSettingsInput({
        title: '  Les  Hoopers ',
        headerColor: '#ABC',
        headerTextColor: '#FFF',
        headerImageId: IMAGE,
        headerLogoId: OTHER_IMAGE,
      }),
    ).toEqual({
      title: 'Les Hoopers',
      headerColor: '#aabbcc',
      headerTextColor: '#ffffff',
      headerImageId: IMAGE,
      headerLogoId: OTHER_IMAGE,
    });
  });

  it('takes no image, as null', () => {
    expect(parseSiteSettingsInput(valid)).toEqual(valid);
  });

  it('lets the same image be the banner and the logo', () => {
    const input = { ...valid, headerImageId: IMAGE, headerLogoId: IMAGE };
    expect(parseSiteSettingsInput(input)).toEqual(input);
  });

  it.each([
    ['an empty title', { ...valid, title: '  ' }],
    ['a title that is too long', { ...valid, title: 'x'.repeat(81) }],
    ['a bad colour', { ...valid, headerColor: 'red' }],
    ['a bad text colour', { ...valid, headerTextColor: 'white' }],
    ['an empty text colour', { ...valid, headerTextColor: '' }],
    ['a text colour that is undefined', { ...valid, headerTextColor: undefined }],
    ['an image that is not an id', { ...valid, headerImageId: 'banner.png' }],
    ['a logo that is not an id', { ...valid, headerLogoId: 'logo.png' }],
    ['an empty image id', { ...valid, headerImageId: '' }],
    ['an image that is undefined', { ...valid, headerImageId: undefined }],
    [
      'no title',
      { headerColor: '#18181b', headerTextColor: null, headerImageId: null, headerLogoId: null },
    ],
    ['no colour', { title: 'x', headerTextColor: null, headerImageId: null, headerLogoId: null }],
    [
      'no image field, so a form cannot clear it by leaving it out',
      { title: 'x', headerColor: '#000', headerTextColor: null },
    ],
    [
      'no text colour field, so a form cannot clear it by leaving it out',
      { title: 'x', headerColor: '#000', headerImageId: null, headerLogoId: null },
    ],
    ['an unknown key', { ...valid, updatedBy: 'someone' }],
    ['nothing', undefined],
    ['text', 'Les Hoopers'],
    ['a list', []],
  ])('refuses %s', (_label, input) => {
    expect(() => parseSiteSettingsInput(input)).toThrow(SiteError);
    try {
      parseSiteSettingsInput(input);
    } catch (error) {
      expect((error as SiteError).code).toBe('invalid_input');
    }
  });
});
