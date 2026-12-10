import { describe, expect, it } from 'vitest';

import { SCOPE_NAME_MAX_LENGTH, slugifyScopeName } from './slug';

const SLUG_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('slugifyScopeName', () => {
  it.each([
    ['Équipe Jeunes', 'equipe-jeunes'],
    ['Été 2026', 'ete-2026'],
    ['À la Française', 'a-la-francaise'],
    ['Partenaires', 'partenaires'],
    ['U13', 'u13'],
  ])('removes accents and capitals: %s gives %s', (input, expected) => {
    expect(slugifyScopeName(input)).toBe(expected);
  });

  it.each([
    ['Cœur', 'coeur'],
    ['Œuvres', 'oeuvres'],
    ['Æther', 'aether'],
    ['Straße', 'strasse'],
  ])('writes ligatures and ß in plain letters: %s gives %s', (input, expected) => {
    expect(slugifyScopeName(input)).toBe(expected);
  });

  it.each([
    ["L'équipe", 'l-equipe'],
    ['équipe_jeunes', 'equipe-jeunes'],
    ['u13.filles', 'u13-filles'],
    ['a   b', 'a-b'],
    ['a - b', 'a-b'],
    ['a & b / c', 'a-b-c'],
    ['a\tb\nc', 'a-b-c'],
  ])('turns every run of other characters into one hyphen: %s gives %s', (input, expected) => {
    expect(slugifyScopeName(input)).toBe(expected);
  });

  it.each([
    ['--U13 !', 'u13'],
    ['  équipe  ', 'equipe'],
    ['...club...', 'club'],
  ])('removes the hyphens at both ends: %s gives %s', (input, expected) => {
    expect(slugifyScopeName(input)).toBe(expected);
  });

  it('keeps digits', () => {
    expect(slugifyScopeName('2026 2027')).toBe('2026-2027');
  });

  it.each(['', '   ', '---', '!?&', '...'])('gives an empty string for %j', (input) => {
    expect(slugifyScopeName(input)).toBe('');
  });

  it('drops emoji and letters outside the Latin alphabet', () => {
    expect(slugifyScopeName('Équipe 🏀')).toBe('equipe');
    expect(slugifyScopeName('🏀')).toBe('');
    expect(slugifyScopeName('篮球')).toBe('');
    expect(slugifyScopeName('Клуб')).toBe('');
    expect(slugifyScopeName('Club 篮球 U13')).toBe('club-u13');
  });

  it('decomposes accents typed as combining marks as well', () => {
    expect(slugifyScopeName('équipe')).toBe('equipe');
  });

  it('cuts a long text at the limit and never ends with a hyphen', () => {
    const long = slugifyScopeName('a'.repeat(100));
    expect(long).toBe('a'.repeat(SCOPE_NAME_MAX_LENGTH));

    // A hyphen falls exactly on the limit: it is removed after the cut.
    const input = `${'a'.repeat(SCOPE_NAME_MAX_LENGTH - 1)} suite`;
    const cut = slugifyScopeName(input);
    expect(cut).toBe('a'.repeat(SCOPE_NAME_MAX_LENGTH - 1));
    expect(cut.endsWith('-')).toBe(false);
    expect(cut.length).toBeLessThanOrEqual(SCOPE_NAME_MAX_LENGTH);
  });

  it('allows at most the limit set for names', () => {
    expect(SCOPE_NAME_MAX_LENGTH).toBe(60);
  });

  it('is idempotent and always gives a valid slug or nothing', () => {
    const inputs = [
      'Équipe Jeunes',
      'équipe-jeunes',
      '--U13 !',
      "L'été de Cœur",
      'a'.repeat(100),
      `${'ab-'.repeat(30)}fin`,
      'Club 篮球 U13',
      '🏀',
      '',
      '   ',
      'equipe-jeunes',
    ];
    for (const input of inputs) {
      const once = slugifyScopeName(input);
      expect(slugifyScopeName(once)).toBe(once);
      if (once !== '') expect(once).toMatch(SLUG_FORMAT);
      expect(once.length).toBeLessThanOrEqual(SCOPE_NAME_MAX_LENGTH);
    }
  });

  it('returns an already valid slug unchanged', () => {
    for (const slug of ['equipe-jeunes', 'u13', 'a', 'a-b-c', '2026', 'club-2026-2027']) {
      expect(slugifyScopeName(slug)).toBe(slug);
    }
  });
});
