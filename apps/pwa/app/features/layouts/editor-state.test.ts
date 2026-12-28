import type { LockedBlock, StoredBlock } from '@hoopers-club/core/layouts/types';
import { describe, expect, it } from 'vitest';

import { editorReducer, type EditorState, initialEditorState, toSaveInput } from './editor-state';

const text = (
  id: string,
  markdown = id,
  minRole: StoredBlock['minRole'] = 'public',
): StoredBlock => ({
  id,
  type: 'markdown',
  minRole,
  data: { markdown },
});
const locked = (id: string): LockedBlock => ({
  id,
  type: 'markdown',
  minRole: 'manager',
  locked: true,
});

const stateOf = (...blocks: (StoredBlock | LockedBlock)[]): EditorState =>
  initialEditorState({ version: 4, blocks });
const ids = (state: EditorState) => state.blocks.map((block) => block.id);

describe('initialEditorState', () => {
  it('starts clean, on the version that was loaded', () => {
    expect(stateOf(text('a'))).toEqual({ blocks: [text('a')], baseVersion: 4, dirty: false });
  });
});

describe('editorReducer', () => {
  it.each([
    [0, ['n', 'a', 'b', 'c']],
    [2, ['a', 'b', 'n', 'c']],
    [3, ['a', 'b', 'c', 'n']],
    [99, ['a', 'b', 'c', 'n']],
    [-5, ['n', 'a', 'b', 'c']],
  ])('adds a block at index %i when one is given', (index, expected) => {
    const next = editorReducer(stateOf(text('a'), text('b'), text('c')), {
      type: 'add',
      id: 'n',
      blockType: 'markdown',
      initialData: { markdown: '' },
      index,
    });

    expect(ids(next)).toEqual(expected);
    expect(next.dirty).toBe(true);
  });

  it('adds a block at the end, public by default, and marks the state dirty', () => {
    const next = editorReducer(stateOf(text('a')), {
      type: 'add',
      id: 'n',
      blockType: 'gallery',
      initialData: { imageIds: [] },
    });

    expect(next.blocks[1]).toEqual({
      id: 'n',
      type: 'gallery',
      minRole: 'public',
      data: { imageIds: [] },
    });
    expect(next.dirty).toBe(true);
  });

  it('changes the data of a block', () => {
    const next = editorReducer(stateOf(text('a'), text('b')), {
      type: 'change',
      id: 'b',
      data: { markdown: 'neuf' },
    });

    expect(next.blocks[1]).toMatchObject({ id: 'b', data: { markdown: 'neuf' } });
    expect(next.blocks[0]).toEqual(text('a'));
    expect(next.dirty).toBe(true);
  });

  it('changes the minimum role of a block', () => {
    const next = editorReducer(stateOf(text('a')), {
      type: 'setMinRole',
      id: 'a',
      minRole: 'member',
    });

    expect(next.blocks[0]).toMatchObject({ minRole: 'member' });
    expect(next.dirty).toBe(true);
  });

  it('moves a block to an index', () => {
    const state = stateOf(text('a'), text('b'), text('c'));

    expect(ids(editorReducer(state, { type: 'move', id: 'a', toIndex: 2 }))).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(ids(editorReducer(state, { type: 'move', id: 'c', toIndex: 0 }))).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('does nothing when a block is moved past an edge or to where it is', () => {
    const state = stateOf(text('a'), text('b'));

    expect(editorReducer(state, { type: 'move', id: 'a', toIndex: -1 })).toBe(state);
    expect(editorReducer(state, { type: 'move', id: 'b', toIndex: 2 })).toBe(state);
    expect(editorReducer(state, { type: 'move', id: 'a', toIndex: 0 })).toBe(state);
    expect(editorReducer(state, { type: 'move', id: 'zzz', toIndex: 0 })).toBe(state);
  });

  it('removes a block', () => {
    const next = editorReducer(stateOf(text('a'), text('b')), { type: 'remove', id: 'a' });

    expect(ids(next)).toEqual(['b']);
    expect(next.dirty).toBe(true);
  });

  it('lets a locked block be moved, and nothing else', () => {
    const state = stateOf(text('a'), locked('l'));

    expect(editorReducer(state, { type: 'change', id: 'l', data: { markdown: 'x' } })).toBe(state);
    expect(editorReducer(state, { type: 'setMinRole', id: 'l', minRole: 'public' })).toBe(state);
    expect(editorReducer(state, { type: 'remove', id: 'l' })).toBe(state);
    expect(ids(editorReducer(state, { type: 'move', id: 'l', toIndex: 0 }))).toEqual(['l', 'a']);
  });

  it('ignores an unknown block', () => {
    const state = stateOf(text('a'));

    expect(editorReducer(state, { type: 'change', id: 'zzz', data: {} })).toBe(state);
    expect(editorReducer(state, { type: 'remove', id: 'zzz' })).toBe(state);
  });

  it('is clean again after a reset, on the new version', () => {
    const dirty = editorReducer(stateOf(text('a')), { type: 'remove', id: 'a' });

    const next = editorReducer(dirty, {
      type: 'reset',
      layout: { version: 9, blocks: [text('z')] },
    });

    expect(next).toEqual({ blocks: [text('z')], baseVersion: 9, dirty: false });
  });
});

describe('toSaveInput', () => {
  it('sends the version loaded and every block in order, a locked one as an id only', () => {
    const state = stateOf(text('a', 'Salut', 'member'), locked('l'));

    expect(toSaveInput(state)).toEqual({
      expectedVersion: 4,
      blocks: [
        { id: 'a', type: 'markdown', minRole: 'member', data: { markdown: 'Salut' } },
        { id: 'l', locked: true },
      ],
    });
  });
});
