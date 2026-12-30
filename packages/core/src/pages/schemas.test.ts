import { describe, expect, it } from 'vitest';

import { LayoutError } from '../layouts/errors';
import { PageError } from './errors';
import { parsePageForm, parsePageInput } from './schemas';

const SCOPE = '11111111-1111-4111-8111-111111111111';
const BLOCK = '22222222-2222-4222-8222-222222222222';

const SCOPE_B = '33333333-3333-4333-8333-333333333333';

const form = (values: Record<string, string>, scopeIds: string[] = []) => ({
  get: (name: string) => (name in values ? values[name] : null),
  getAll: (name: string) => (name === 'scopeIds' ? scopeIds : []),
});

describe('parsePageForm', () => {
  it('reads a complete form', () => {
    const { input, layout } = parsePageForm(
      form(
        {
          title: '  À propos ',
          slug: 'a-propos',
          parentId: '',
          publicationStatus: 'published',
          publicationStartDate: '2026-07-15T10:30',
          publicationEndDate: '',
          scopeMode: 'own',
          minRole: 'member',
          seoTitle: ' Titre ',
          seoDescription: '',
          seoImageId: '',
          expectedVersion: '3',
          layout: JSON.stringify({
            expectedVersion: 2,
            blocks: [{ id: BLOCK, type: 'separator', minRole: 'public', data: {} }],
          }),
        },
        [SCOPE],
      ),
    );

    expect(input).toEqual({
      title: 'À propos',
      slug: 'a-propos',
      parentId: null,
      publicationStatus: 'published',
      publicationStartDate: new Date('2026-07-15T08:30:00Z'),
      publicationEndDate: null,
      scope: { mode: 'own', scopeIds: [SCOPE] },
      minRole: 'member',
      seoTitle: 'Titre',
      seoDescription: null,
      seoImageId: null,
      expectedVersion: 3,
    });
    expect(layout?.blocks).toHaveLength(1);
  });

  it('defaults to a draft that inherits, with no layout', () => {
    const { input, layout } = parsePageForm(form({ title: 'Titre', slug: 'titre' }));
    expect(input).toMatchObject({
      publicationStatus: 'draft',
      scope: { mode: 'inherit', scopeIds: [] },
      minRole: null,
      expectedVersion: 1,
    });
    expect(layout).toBeUndefined();
  });

  it('reads an own scope mode with no scope as no scope', () => {
    expect(parsePageForm(form({ title: 'T', slug: 's', scopeMode: 'own' })).input.scope).toEqual({
      mode: 'own',
      scopeIds: [],
    });
  });

  it('reads several scopes, skipping blank values', () => {
    const { input } = parsePageForm(
      form({ title: 'T', slug: 's', scopeMode: 'own' }, [SCOPE, '', SCOPE_B]),
    );
    expect(input.scope).toEqual({ mode: 'own', scopeIds: [SCOPE, SCOPE_B] });
  });

  it('refuses scopes with the inherit mode, a duplicate, an unknown mode and too many scopes', () => {
    const bad = (values: Record<string, string>, ids: string[]) => () =>
      parsePageForm(form({ title: 'T', slug: 's', ...values }, ids));
    expect(bad({ scopeMode: 'inherit' }, [SCOPE])).toThrow(PageError);
    expect(bad({ scopeMode: 'own' }, [SCOPE, SCOPE])).toThrow(PageError);
    expect(bad({ scopeMode: 'none' }, [])).toThrow(PageError);
    expect(bad({ scopeMode: 'own' }, ['partners'])).toThrow(PageError);
    expect(
      bad(
        { scopeMode: 'own' },
        Array.from(
          { length: 21 },
          (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        ),
      ),
    ).toThrow(PageError);
  });

  it.each([
    ['an empty title', { title: ' ', slug: 's' }],
    ['a title that is too long', { title: 'x'.repeat(121), slug: 's' }],
    ['an unknown status', { title: 'T', slug: 's', publicationStatus: 'archived' }],
    ['an unknown role', { title: 'T', slug: 's', minRole: 'god' }],
    ['a scope mode that does not exist', { title: 'T', slug: 's', scopeMode: 'scope' }],
    ['a parent that is not an id', { title: 'T', slug: 's', parentId: 'nope' }],
    ['a date that is not a date', { title: 'T', slug: 's', publicationStartDate: 'demain' }],
    ['a SEO title that is too long', { title: 'T', slug: 's', seoTitle: 'x'.repeat(71) }],
    ['a description that is too long', { title: 'T', slug: 's', seoDescription: 'x'.repeat(201) }],
    ['a version that is not a number', { title: 'T', slug: 's', expectedVersion: 'abc' }],
  ])('refuses %s', (_label, values) => {
    expect(() => parsePageForm(form(values))).toThrow(PageError);
  });

  it('refuses a layout field that is not a layout', () => {
    expect(() => parsePageForm(form({ title: 'T', slug: 's', layout: '{"nope":1}' }))).toThrow(
      LayoutError,
    );
  });
});

describe('parsePageInput', () => {
  it('ignores the version that the form carries for a new page', () => {
    const { expectedVersion, ...fields } = parsePageForm(form({ title: 'T', slug: 's' })).input;

    expect(expectedVersion).toBe(1);
    expect(parsePageInput({ ...fields, expectedVersion })).toEqual(fields);
  });

  it('refuses an unknown key', () => {
    expect(() =>
      parsePageInput({
        title: 'T',
        slug: 's',
        parentId: null,
        publicationStatus: 'draft',
        publicationStartDate: null,
        publicationEndDate: null,
        scope: { mode: 'inherit', scopeIds: [] },
        minRole: null,
        seoTitle: null,
        seoDescription: null,
        seoImageId: null,
        path: 'hacked',
      }),
    ).toThrow(PageError);
  });
});
