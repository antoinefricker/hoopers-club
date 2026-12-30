import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { type PlayError } from './errors';
import {
  documentColumns,
  normalizeDocument,
  parsePlayDocument,
  parsePlayInput,
  parseUpdatePlayInput,
} from './schemas';

const document = {
  id: 'ignored',
  name: 'ignored',
  court: 'fiba',
  players: [],
  branches: [],
  rootBranchId: 'root',
};
const SCOPE = '11111111-1111-4111-8111-111111111111';
const input = {
  title: ' Horns ',
  publicationStatus: 'draft',
  scopeIds: [],
  minRole: 'public',
  data: document,
};

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return (error as PlayError).code;
  }
  return undefined;
}

describe('plays schemas', () => {
  it('reads a document by its shape', () => {
    expect(parsePlayDocument(document).court).toBe('fiba');
    expect(codeOf(() => parsePlayDocument({ ...document, court: 'ncaa' }))).toBe(
      'invalid_document',
    );
    expect(codeOf(() => parsePlayDocument({ ...document, players: 'none' }))).toBe(
      'invalid_document',
    );
    expect(codeOf(() => parsePlayDocument(null))).toBe('invalid_document');
  });

  it('reads the balls and the row order by their shape, and a legacy play without them', () => {
    expect(parsePlayDocument(document).balls).toBeUndefined();
    const several = {
      ...document,
      balls: [
        { id: 'ball', number: 1 },
        { id: 'ball-two', number: 2, label: 'Second' },
      ],
      rowOrder: ['ball-two', 'ball'],
    };
    expect(parsePlayDocument(several).balls).toHaveLength(2);
    expect(parsePlayDocument({ ...document, balls: [] }).balls).toEqual([]);

    for (const balls of [5, [{ id: 'ball' }], [{ id: 'ball', number: 1.5 }], [{ number: 1 }]]) {
      expect(codeOf(() => parsePlayDocument({ ...document, balls }))).toBe('invalid_document');
    }
    expect(
      codeOf(() =>
        parsePlayDocument({ ...document, balls: [{ id: 'ball', number: 1, label: 3 }] }),
      ),
    ).toBe('invalid_document');
    for (const rowOrder of ['ball', [1], { ball: 0 }]) {
      expect(codeOf(() => parsePlayDocument({ ...document, rowOrder }))).toBe('invalid_document');
    }
  });

  it('gives the document the id and the title of the row', () => {
    const play = normalizeDocument(document, SCOPE, 'Horns');
    expect(play.id).toBe(SCOPE);
    expect(play.name).toBe('Horns');
  });

  it('copies court and extent out of the document, the whole floor by default', () => {
    expect(documentColumns(parsePlayDocument(document))).toEqual({ court: 'fiba', extent: 'full' });
    expect(
      documentColumns(parsePlayDocument({ ...document, court: 'nba', extent: 'half' })),
    ).toEqual({ court: 'nba', extent: 'half' });
  });

  it('accepts several distinct scopes, up to 20', () => {
    const other = '22222222-2222-4222-8222-222222222222';
    expect(parsePlayInput({ ...input, scopeIds: [SCOPE, other] }).scopeIds).toEqual([SCOPE, other]);
    const twenty = Array.from({ length: 20 }, () => randomUUID());
    expect(parsePlayInput({ ...input, scopeIds: twenty }).scopeIds).toHaveLength(20);
  });

  it('trims the title and drops the expected version of a new play', () => {
    expect(parsePlayInput({ ...input, expectedVersion: 3 }).title).toBe('Horns');
  });

  it.each([
    ['an empty title', { title: '  ' }],
    ['an unknown status', { publicationStatus: 'archived' }],
    ['an unknown role', { minRole: 'owner' }],
    ['a scope that is not an id', { scopeIds: ['nope'] }],
    ['a repeated scope', { scopeIds: [SCOPE, SCOPE] }],
    ['too many scopes', { scopeIds: Array.from({ length: 21 }, () => randomUUID()) }],
    ['the old single scope', { scopeId: null }],
    ['an unknown field', { extra: 1 }],
  ])('refuses %s', (_name, change) => {
    expect(codeOf(() => parsePlayInput({ ...input, ...change }))).toBe('invalid_input');
  });

  it('needs a positive version to update', () => {
    expect(parseUpdatePlayInput({ ...input, expectedVersion: 2 }).expectedVersion).toBe(2);
    expect(codeOf(() => parseUpdatePlayInput(input))).toBe('invalid_input');
    expect(codeOf(() => parseUpdatePlayInput({ ...input, expectedVersion: 0 }))).toBe(
      'invalid_input',
    );
  });
});
