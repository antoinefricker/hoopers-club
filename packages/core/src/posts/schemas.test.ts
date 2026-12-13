import { describe, expect, it } from 'vitest';

import { type PostError, type TaxonomyError } from './errors';
import { parsePostForm, parsePostInput, parseTaxonomyInput, parseUpdatePostInput } from './schemas';

const ID = (n: number) => `${n.toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;

const valid = {
  title: ' Un communiqué ',
  slug: ' un-communique ',
  excerpt: '',
  publicationStatus: 'draft',
  publicationStartDate: null,
  publicationEndDate: null,
  scopeId: null,
  minRole: 'public',
  categoryIds: [],
  tagIds: [],
  seoTitle: '',
  seoDescription: '',
  seoImageId: null,
};

const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as PostError | TaxonomyError).code;
  }
  return undefined;
};

describe('parsePostInput', () => {
  it('trims the text and turns blank optional text into null', () => {
    expect(parsePostInput(valid)).toMatchObject({
      title: 'Un communiqué',
      slug: 'un-communique',
      excerpt: null,
      seoTitle: null,
      seoDescription: null,
    });
  });

  it('ignores an expectedVersion, which a new post does not have', () => {
    expect(parsePostInput({ ...valid, expectedVersion: 3 })).not.toHaveProperty('expectedVersion');
  });

  it.each<[string, Record<string, unknown>]>([
    ['an empty title', { title: '  ' }],
    ['a title that is too long', { title: 'a'.repeat(121) }],
    ['an excerpt that is too long', { excerpt: 'a'.repeat(301) }],
    ['an SEO title that is too long', { seoTitle: 'a'.repeat(71) }],
    ['an SEO description that is too long', { seoDescription: 'a'.repeat(201) }],
    ['an unknown status', { publicationStatus: 'archived' }],
    ['an unknown role', { minRole: 'superuser' }],
    ['a scope that is not an id', { scopeId: 'nope' }],
    ['an unknown field', { extra: true }],
    ['a category that is not an id', { categoryIds: ['nope'] }],
  ])('refuses %s', (_name, change) => {
    expect(codeOf(() => parsePostInput({ ...valid, ...change }))).toBe('invalid_input');
  });

  it('removes duplicate categories and tags', () => {
    const parsed = parsePostInput({
      ...valid,
      categoryIds: [ID(1), ID(1)],
      tagIds: [ID(2), ID(2)],
    });
    expect(parsed.categoryIds).toEqual([ID(1)]);
    expect(parsed.tagIds).toEqual([ID(2)]);
  });

  it('names the list that is too long', () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => ID(i + 1));
    expect(parsePostInput({ ...valid, categoryIds: many(3) }).categoryIds).toHaveLength(3);
    expect(codeOf(() => parsePostInput({ ...valid, categoryIds: many(4) }))).toBe(
      'too_many_categories',
    );
    expect(parsePostInput({ ...valid, tagIds: many(9) }).tagIds).toHaveLength(9);
    expect(codeOf(() => parsePostInput({ ...valid, tagIds: many(11) }))).toBe('too_many_tags');
  });
});

describe('parseUpdatePostInput', () => {
  it('needs a positive integer version', () => {
    expect(parseUpdatePostInput({ ...valid, expectedVersion: 2 }).expectedVersion).toBe(2);
    expect(codeOf(() => parseUpdatePostInput({ ...valid, expectedVersion: 0 }))).toBe(
      'invalid_input',
    );
    expect(codeOf(() => parseUpdatePostInput(valid))).toBe('invalid_input');
  });
});

describe('parseTaxonomyInput', () => {
  it('trims and accepts a slug and a label', () => {
    expect(parseTaxonomyInput({ slug: ' equipe-u13 ', label: ' Équipe U13 ' })).toEqual({
      slug: 'equipe-u13',
      label: 'Équipe U13',
    });
  });

  it.each<[string, Record<string, unknown>]>([
    ['an empty slug', { slug: '' }],
    ['a slug with capitals', { slug: 'Equipe' }],
    ['a slug with a double hyphen', { slug: 'a--b' }],
    ['a slug with a space', { slug: 'a b' }],
    ['an empty label', { label: ' ' }],
    ['a label that is too long', { label: 'a'.repeat(61) }],
  ])('refuses %s', (_name, change) => {
    expect(codeOf(() => parseTaxonomyInput({ slug: 'ok', label: 'Ok', ...change }))).toBe(
      'invalid_input',
    );
  });
});

describe('parsePostForm', () => {
  const form = (values: Record<string, string | string[]>) => ({
    get: (name: string) => {
      const value = values[name];
      return Array.isArray(value) ? value[0] : value;
    },
    getAll: (name: string) => {
      const value = values[name];
      return value === undefined ? [] : Array.isArray(value) ? value : [value];
    },
  });

  it('reads the fields with their defaults', () => {
    const { input, layout } = parsePostForm(form({ title: 'Titre', slug: 'titre' }));
    expect(input).toMatchObject({
      title: 'Titre',
      slug: 'titre',
      publicationStatus: 'draft',
      scopeId: null,
      minRole: 'public',
      categoryIds: [],
      tagIds: [],
      expectedVersion: 1,
    });
    expect(layout).toBeUndefined();
  });

  it('reads the dates in Paris time, the scope, the lists and the version', () => {
    const { input } = parsePostForm(
      form({
        title: 'Titre',
        slug: 'titre',
        publicationStatus: 'published',
        publicationStartDate: '2026-07-01T12:00',
        scope: ID(1),
        minRole: 'member',
        categoryIds: [ID(2), ID(3)],
        tagIds: [ID(4)],
        expectedVersion: '5',
      }),
    );
    expect(input.publicationStartDate?.toISOString()).toBe('2026-07-01T10:00:00.000Z');
    expect(input).toMatchObject({
      scopeId: ID(1),
      minRole: 'member',
      categoryIds: [ID(2), ID(3)],
      tagIds: [ID(4)],
      expectedVersion: 5,
    });
  });

  it('reads the scope none as no scope', () => {
    expect(parsePostForm(form({ title: 'T', slug: 't', scope: 'none' })).input.scopeId).toBeNull();
  });

  it('refuses a date that is not a date', () => {
    expect(
      codeOf(() => parsePostForm(form({ title: 'T', slug: 't', publicationStartDate: 'demain' }))),
    ).toBe('invalid_input');
  });

  it('reads the layout field', () => {
    const layout = JSON.stringify({ expectedVersion: 1, blocks: [] });
    expect(parsePostForm(form({ title: 'T', slug: 't', layout })).layout).toBeDefined();
  });
});
