import { describe, expect, it } from 'vitest';

import { findOverlaps } from './assignment-coverage';

describe('findOverlaps', () => {
  it('finds nothing when there is nothing to compare with', () => {
    expect(findOverlaps([], 'editor:global')).toEqual([]);
  });

  it('says a global role covers a lower or equal role on any scope', () => {
    expect(findOverlaps(['manager:global'], 'editor:s1')).toEqual([
      { value: 'manager:global', relation: 'covers-new' },
    ]);
    expect(findOverlaps(['editor:global'], 'editor:s1')).toEqual([
      { value: 'editor:global', relation: 'covers-new' },
    ]);
  });

  it('says a scoped role covers a lower or equal role on its own scope only', () => {
    expect(findOverlaps(['manager:s1'], 'editor:s1')).toEqual([
      { value: 'manager:s1', relation: 'covers-new' },
    ]);
    expect(findOverlaps(['manager:s1'], 'editor:s2')).toEqual([]);
    expect(findOverlaps(['manager:s1'], 'editor:global')).toEqual([]);
  });

  it('finds an existing role that the new one covers', () => {
    expect(findOverlaps(['editor:s1', 'member:s2'], 'manager:global')).toEqual([
      { value: 'editor:s1', relation: 'covered-by-new' },
      { value: 'member:s2', relation: 'covered-by-new' },
    ]);
    expect(findOverlaps(['editor:s1'], 'editor:global')).toEqual([
      { value: 'editor:s1', relation: 'covered-by-new' },
    ]);
  });

  it('keeps a role that adds something: a higher role on a scope, a global lower one', () => {
    expect(findOverlaps(['editor:global'], 'manager:s1')).toEqual([]);
    expect(findOverlaps(['member:global'], 'editor:s1')).toEqual([]);
  });

  it('does not count the same pair twice, which is a duplicate', () => {
    expect(findOverlaps(['editor:s1'], 'editor:s1')).toEqual([]);
  });

  it('ignores a value it cannot read', () => {
    expect(findOverlaps(['nonsense'], 'editor:s1')).toEqual([]);
    expect(findOverlaps(['editor:s1'], 'nonsense')).toEqual([]);
  });
});
