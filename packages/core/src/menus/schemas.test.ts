import { describe, expect, it } from 'vitest';

import { MenuError } from './errors';
import {
  menuItemInputSchema,
  menuLabelSchema,
  menuTargetSchema,
  parseSaveMenuInput,
  saveMenuInputSchema,
} from './schemas';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const item = (overrides: Record<string, unknown> = {}) => ({
  id: ID,
  parentId: null,
  position: 0,
  label: 'Accueil',
  target: { type: 'none' },
  ...overrides,
});

describe('menuLabelSchema', () => {
  it('trims and collapses inner spaces', () => {
    expect(menuLabelSchema.parse('  Le   club \n de  basket ')).toBe('Le club de basket');
  });

  it('takes 1 to 60 characters', () => {
    expect(menuLabelSchema.parse('é'.repeat(60))).toHaveLength(60);
    expect(menuLabelSchema.safeParse('é'.repeat(61)).success).toBe(false);
    expect(menuLabelSchema.safeParse('').success).toBe(false);
    expect(menuLabelSchema.safeParse('   ').success).toBe(false);
    expect(menuLabelSchema.safeParse(12).success).toBe(false);
  });

  it('counts the length after the spaces are collapsed', () => {
    expect(menuLabelSchema.safeParse(`${'a'.repeat(59)}      b`).success).toBe(false);
    expect(menuLabelSchema.safeParse(`${'a '.repeat(30)}`.trim()).success).toBe(true);
  });
});

describe('menuTargetSchema', () => {
  it('reads each of the four targets', () => {
    expect(menuTargetSchema.parse({ type: 'none' })).toEqual({ type: 'none' });
    expect(menuTargetSchema.parse({ type: 'page', pageId: ID })).toEqual({
      type: 'page',
      pageId: ID,
    });
    expect(menuTargetSchema.parse({ type: 'url', url: ' https://example.com ' })).toEqual({
      type: 'url',
      url: 'https://example.com',
    });
    expect(menuTargetSchema.parse({ type: 'route', route: 'login' })).toEqual({
      type: 'route',
      route: 'login',
    });
  });

  it('reads the blog route, a post, and a post that was deleted', () => {
    expect(menuTargetSchema.parse({ type: 'route', route: 'blog' })).toEqual({
      type: 'route',
      route: 'blog',
    });
    expect(menuTargetSchema.parse({ type: 'post', postId: ID })).toEqual({
      type: 'post',
      postId: ID,
    });
    expect(menuTargetSchema.parse({ type: 'post', postId: null })).toEqual({
      type: 'post',
      postId: null,
    });
  });

  it('keeps a page that was deleted, as a page with no id', () => {
    expect(menuTargetSchema.parse({ type: 'page', pageId: null })).toEqual({
      type: 'page',
      pageId: null,
    });
  });

  it.each([
    { type: 'page', pageId: 'not-a-uuid' },
    { type: 'page' },
    { type: 'url', url: 'javascript:alert(1)' },
    { type: 'url', url: 'example.com' },
    { type: 'url', url: '' },
    { type: 'route', route: 'forum' },
    { type: 'route' },
    { type: 'post', postId: 'not-a-uuid' },
    { type: 'post' },
    { type: 'post', postId: ID, pageId: ID },
    { type: 'none', url: 'https://example.com' },
    { type: 'url', url: 'https://example.com', route: 'login' },
    {},
  ])('refuses %j', (target) => {
    expect(menuTargetSchema.safeParse(target).success).toBe(false);
  });
});

describe('menuItemInputSchema', () => {
  it('reads an item and cleans its label', () => {
    expect(menuItemInputSchema.parse(item({ label: '  Accueil ' }))).toEqual(item());
  });

  it.each([
    ['id', { id: 'x' }],
    ['parent id', { parentId: 'x' }],
    ['negative position', { position: -1 }],
    ['fractional position', { position: 0.5 }],
    ['text position', { position: '0' }],
    ['extra field', { colour: 'red' }],
  ])('refuses a bad %s', (_name, override) => {
    expect(menuItemInputSchema.safeParse(item(override)).success).toBe(false);
  });
});

describe('saveMenuInputSchema', () => {
  it('reads a version and a list of items, possibly empty', () => {
    expect(saveMenuInputSchema.parse({ version: 1, items: [] })).toEqual({ version: 1, items: [] });
    expect(
      saveMenuInputSchema.parse({ version: 3, items: [item(), item({ id: OTHER, parentId: ID })] })
        .items,
    ).toHaveLength(2);
  });

  it.each([
    { items: [] },
    { version: 0, items: [] },
    { version: 1.5, items: [] },
    { version: 1 },
    { version: 1, items: 'x' },
    { version: 1, items: [], extra: true },
  ])('refuses %j', (input) => {
    expect(saveMenuInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('parseSaveMenuInput', () => {
  it('returns the clean input', () => {
    expect(
      parseSaveMenuInput({ version: 2, items: [item({ label: ' A ' })] }).items[0]!.label,
    ).toBe('A');
  });

  it('throws a MenuError with invalid_input', () => {
    expect(() => parseSaveMenuInput({ version: 'x' })).toThrow(MenuError);
    expect(() => parseSaveMenuInput(null)).toThrow(
      expect.objectContaining({ code: 'invalid_input' }),
    );
  });
});
