import { describe, expect, it } from 'vitest';

import { entityName } from './entity-name';

describe('entityName', () => {
  it('uses the coach own name when they have given one', () => {
    expect(entityName({ team: 'offense', number: '1', label: 'Pivot' })).toBe('Pivot');
  });

  it('falls back to the side and the number when they have not', () => {
    // Both teams number 1..5 on their own, so the side has to be in it: a bare "2" named two
    // different players.
    expect(entityName({ team: 'offense', number: '2' })).toBe('Attaque 2');
    expect(entityName({ team: 'defense', number: '2' })).toBe('Défense 2');
  });

  it('treats an empty name as no name', () => {
    expect(entityName({ team: 'offense', number: '1', label: '' })).toBe('Attaque 1');
  });

  it('treats a name of nothing but spaces as no name', () => {
    // Trusted, it would leave a row visibly blank with nothing to read and nothing to say.
    expect(entityName({ team: 'defense', number: '3', label: '   ' })).toBe('Défense 3');
  });

  it('trims a name the coach padded', () => {
    expect(entityName({ team: 'offense', number: '1', label: '  Meneur ' })).toBe('Meneur');
  });

  it('names the ball outright, it having no number and no side', () => {
    expect(entityName({ team: 'ball', number: '' })).toBe('Ballon');
  });

  it('lets the coach name the ball too', () => {
    expect(entityName({ team: 'ball', number: '', label: 'Le ballon' })).toBe('Le ballon');
  });

  it('numbers every ball after the first, as its row does', () => {
    // The same words as `ballLabel`: the court, the timeline and the problems list agree.
    expect(entityName({ team: 'ball', number: '1' })).toBe('Ballon');
    expect(entityName({ team: 'ball', number: '2' })).toBe('Ballon 2');
    expect(entityName({ team: 'ball', number: '12', label: '  ' })).toBe('Ballon 12');
    expect(entityName({ team: 'ball', number: '3', label: ' Le rouge ' })).toBe('Le rouge');
  });
});
