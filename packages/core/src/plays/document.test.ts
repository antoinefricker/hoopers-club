import { describe, expect, it } from 'vitest';

import { DEFAULT_PLAY_DURATION, emptyPlayDocument, withDurationFloor } from './document';
import { validatePlay } from './engine';
import { documentColumns, normalizeDocument, parsePlayDocument, parsePlayForm } from './schemas';

const form = (fields: Record<string, string>, scopeIds: string[] = []) => ({
  get: (name: string) => fields[name] ?? null,
  getAll: (name: string) => (name === 'scopeIds' ? scopeIds : []),
});

const base = {
  title: 'Horns',
  publicationStatus: 'draft',
  minRole: 'public',
  expectedVersion: '4',
};

describe('emptyPlayDocument', () => {
  it('has one branch, nothing on the court and no issue', () => {
    const play = emptyPlayDocument('nba', 'half');
    expect(play.players).toEqual([]);
    expect(play.balls).toEqual([{ id: 'ball', number: 1 }]);
    expect(play.branches).toHaveLength(1);
    expect(play.rootBranchId).toBe(play.branches[0]!.id);
    expect(validatePlay(play)).toEqual([]);
    expect(documentColumns(parsePlayDocument(play))).toEqual({ court: 'nba', extent: 'half' });
  });

  it('has a length, so that its timeline has room for a first step', () => {
    expect(emptyPlayDocument('fiba').duration).toBe(DEFAULT_PLAY_DURATION);
  });

  it('gets the id and the name of the row when it is stored', () => {
    const play = normalizeDocument(emptyPlayDocument('fiba'), 'row-id', 'Horns');
    expect(play.id).toBe('row-id');
    expect(play.name).toBe('Horns');
  });
});

describe('withDurationFloor', () => {
  it.each([[undefined], [0]])('gives an empty play of length %s the default length', (duration) => {
    const play = { ...emptyPlayDocument('fiba'), duration };
    expect(withDurationFloor(play).duration).toBe(DEFAULT_PLAY_DURATION);
  });

  it('keeps a length that is already set', () => {
    const play = { ...emptyPlayDocument('fiba'), duration: 12 };
    expect(withDurationFloor(play)).toBe(play);
  });

  it('keeps a play that is animated and has no length, which ends where its animation does', () => {
    const play = { ...emptyPlayDocument('fiba'), duration: undefined };
    play.branches[0]!.tracks.ball = [{ t: 4, position: { x: 1, y: 1 } }];
    expect(withDurationFloor(play)).toBe(play);
  });
});

describe('parsePlayForm', () => {
  it('builds an empty drawing with the court and the extent of the form', () => {
    const input = parsePlayForm(form({ ...base, court: 'nba', extent: 'half' }));
    expect(input).toMatchObject({
      title: 'Horns',
      scopeIds: [],
      expectedVersion: 4,
      data: { court: 'nba', extent: 'half', players: [] },
    });
  });

  it('keeps the stored drawing and only changes the court and the extent', () => {
    const stored = { ...emptyPlayDocument('fiba'), duration: 12 };
    const input = parsePlayForm(form({ ...base, court: 'nba', extent: 'half' }), stored);
    expect(input.data).toMatchObject({
      rootBranchId: stored.rootBranchId,
      duration: 12,
      court: 'nba',
      extent: 'half',
    });
  });

  it('keeps the stored court when the form says none', () => {
    const stored = emptyPlayDocument('nba', 'half');
    expect(parsePlayForm(form(base), stored).data).toMatchObject({ court: 'nba', extent: 'half' });
  });

  it('prefers the drawing of the form to the stored one', () => {
    const drawn = { ...emptyPlayDocument('fiba'), duration: 30 };
    const input = parsePlayForm(
      form({ ...base, data: JSON.stringify(drawn) }),
      emptyPlayDocument('fiba'),
    );
    expect(input.data).toMatchObject({ duration: 30 });
  });

  it('reads the repeated scope ids, and none as no scope', () => {
    const one = '11111111-1111-4111-8111-111111111111';
    const two = '22222222-2222-4222-8222-222222222222';
    expect(parsePlayForm(form(base, [one, two])).scopeIds).toEqual([one, two]);
    expect(parsePlayForm(form(base, [one, ''])).scopeIds).toEqual([one]);
    expect(parsePlayForm(form(base)).scopeIds).toEqual([]);
  });

  it('reads a missing version as 1', () => {
    expect(parsePlayForm(form({ ...base, expectedVersion: '' })).expectedVersion).toBe(1);
  });

  it.each([
    ['an unknown court', { court: 'ncaa' }, 'invalid_input'],
    ['an unknown extent', { extent: 'quarter' }, 'invalid_input'],
    ['a drawing that is not JSON', { data: '{nope' }, 'invalid_document'],
    ['an empty title', { title: ' ' }, 'invalid_input'],
  ])('refuses %s', (_name, change, code) => {
    expect(() => parsePlayForm(form({ ...base, ...change }))).toThrowError(
      expect.objectContaining({ code }),
    );
  });
});
