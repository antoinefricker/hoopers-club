import type { MenuTarget } from '@hoopers-club/core/menus/types';
import { describe, expect, it } from 'vitest';

import {
  canAddItem,
  canIndent,
  canMove,
  canOutdent,
  type DraftItem,
  initialTreeState,
  problemsOf,
  toSaveInput,
  type TreeAction,
  treeReducer,
  type TreeState,
} from './tree-state';

const NONE: MenuTarget = { type: 'none' };
const item = (
  id: string,
  parentId: string | null = null,
  target: MenuTarget = NONE,
): DraftItem => ({
  id,
  parentId,
  label: id.toUpperCase(),
  target,
});

/** A menu of: A (A1, A2), B, C (C1). */
function sample(): TreeState {
  return {
    baseVersion: 4,
    dirty: false,
    items: [item('a'), item('a1', 'a'), item('a2', 'a'), item('b'), item('c'), item('c1', 'c')],
  };
}

const run = (state: TreeState, ...actions: TreeAction[]) => actions.reduce(treeReducer, state);
const order = (state: TreeState) => state.items.map((entry) => entry.id);
const parents = (state: TreeState) => state.items.map((entry) => entry.parentId);

describe('initialTreeState', () => {
  it('starts clean from the loaded menu, keeping its version', () => {
    const state = initialTreeState({
      version: 7,
      items: [{ ...item('a'), position: 0, state: null, page: null }],
    });

    expect(state).toEqual({ items: [item('a')], baseVersion: 7, dirty: false });
  });
});

describe('add', () => {
  it('adds a heading at the end of the root items', () => {
    const state = run(sample(), { type: 'add', id: 'n', label: 'Nouvel élément' });

    expect(order(state)).toEqual(['a', 'a1', 'a2', 'b', 'c', 'c1', 'n']);
    expect(state.items.at(-1)).toEqual({
      id: 'n',
      parentId: null,
      label: 'Nouvel élément',
      target: { type: 'none' },
    });
    expect(state.dirty).toBe(true);
  });

  it('stops at 50 items', () => {
    const full: TreeState = {
      baseVersion: 1,
      dirty: false,
      items: Array.from({ length: 50 }, (_, index) => item(`i${index}`)),
    };

    expect(canAddItem(full)).toBe(false);
    expect(run(full, { type: 'add', id: 'n', label: 'x' })).toBe(full);
    expect(canAddItem({ ...full, items: full.items.slice(1) })).toBe(true);
  });
});

describe('update', () => {
  it('changes the label or the target of one item', () => {
    const state = run(
      sample(),
      { type: 'update', id: 'b', label: 'Renommé' },
      { type: 'update', id: 'c', target: { type: 'url', url: 'https://example.com' } },
    );

    expect(state.items.find((entry) => entry.id === 'b')).toMatchObject({
      label: 'Renommé',
      target: NONE,
    });
    expect(state.items.find((entry) => entry.id === 'c')).toMatchObject({
      label: 'C',
      target: { type: 'url', url: 'https://example.com' },
    });
    expect(state.dirty).toBe(true);
  });

  it('ignores an item that does not exist', () => {
    const before = sample();
    expect(run(before, { type: 'update', id: 'zzz', label: 'x' })).toBe(before);
  });
});

describe('remove', () => {
  it('removes an item', () => {
    expect(order(run(sample(), { type: 'remove', id: 'b' }))).toEqual(['a', 'a1', 'a2', 'c', 'c1']);
    expect(order(run(sample(), { type: 'remove', id: 'a1' }))).toEqual(['a', 'a2', 'b', 'c', 'c1']);
  });

  it('takes the children of a removed parent with it', () => {
    expect(order(run(sample(), { type: 'remove', id: 'a' }))).toEqual(['b', 'c', 'c1']);
  });

  it('ignores an item that does not exist', () => {
    const before = sample();
    expect(run(before, { type: 'remove', id: 'zzz' })).toBe(before);
  });
});

describe('move', () => {
  it('moves a root item with its children', () => {
    expect(order(run(sample(), { type: 'move', id: 'b', by: -1 }))).toEqual([
      'b',
      'a',
      'a1',
      'a2',
      'c',
      'c1',
    ]);
    expect(order(run(sample(), { type: 'move', id: 'a', by: 1 }))).toEqual([
      'b',
      'a',
      'a1',
      'a2',
      'c',
      'c1',
    ]);
  });

  it('moves a child among its own siblings only', () => {
    expect(order(run(sample(), { type: 'move', id: 'a2', by: -1 }))).toEqual([
      'a',
      'a2',
      'a1',
      'b',
      'c',
      'c1',
    ]);
  });

  it('does nothing at the ends', () => {
    const before = sample();
    expect(canMove(before, 'a', -1)).toBe(false);
    expect(canMove(before, 'c', 1)).toBe(false);
    expect(canMove(before, 'a1', -1)).toBe(false);
    expect(canMove(before, 'a2', 1)).toBe(false);
    expect(canMove(before, 'c1', 1)).toBe(false);
    expect(canMove(before, 'b', 1)).toBe(true);
    expect(run(before, { type: 'move', id: 'a', by: -1 })).toBe(before);
    expect(run(before, { type: 'move', id: 'zzz', by: 1 })).toBe(before);
  });
});

describe('moveOver (a drag)', () => {
  it('puts an item where the one it is dropped on was, among siblings', () => {
    expect(order(run(sample(), { type: 'moveOver', id: 'a', overId: 'c' }))).toEqual([
      'b',
      'c',
      'c1',
      'a',
      'a1',
      'a2',
    ]);
    expect(order(run(sample(), { type: 'moveOver', id: 'c', overId: 'a' }))).toEqual([
      'c',
      'c1',
      'a',
      'a1',
      'a2',
      'b',
    ]);
    expect(order(run(sample(), { type: 'moveOver', id: 'a1', overId: 'a2' }))).toEqual([
      'a',
      'a2',
      'a1',
      'b',
      'c',
      'c1',
    ]);
  });

  it('does not change the level: a drop on an item of another group does nothing', () => {
    const before = sample();
    expect(run(before, { type: 'moveOver', id: 'a1', overId: 'b' })).toBe(before);
    expect(run(before, { type: 'moveOver', id: 'b', overId: 'a1' })).toBe(before);
    expect(run(before, { type: 'moveOver', id: 'a1', overId: 'c1' })).toBe(before);
  });
});

describe('indent', () => {
  it('makes a root item the last child of the root item before it', () => {
    const state = run(sample(), { type: 'indent', id: 'b' });

    expect(order(state)).toEqual(['a', 'a1', 'a2', 'b', 'c', 'c1']);
    expect(parents(state)).toEqual([null, 'a', 'a', 'a', null, 'c']);
  });

  it('is not possible for the first item, or for an item that has children', () => {
    const before = sample();
    expect(canIndent(before, 'a')).toBe(false);
    expect(canIndent(before, 'c')).toBe(false);
    expect(canIndent(before, 'a1')).toBe(false);
    expect(canIndent(before, 'b')).toBe(true);
    expect(run(before, { type: 'indent', id: 'a' })).toBe(before);
    expect(run(before, { type: 'indent', id: 'c' })).toBe(before);
    expect(run(before, { type: 'indent', id: 'a1' })).toBe(before);
  });
});

describe('outdent', () => {
  it('puts a child right after its parent and the siblings that follow it', () => {
    const state = run(sample(), { type: 'outdent', id: 'a1' });

    expect(order(state)).toEqual(['a', 'a2', 'a1', 'b', 'c', 'c1']);
    expect(parents(state)).toEqual([null, 'a', null, null, null, 'c']);
  });

  it('works for the last child too, and is not possible for a root item', () => {
    const before = sample();
    expect(order(run(before, { type: 'outdent', id: 'c1' }))).toEqual([
      'a',
      'a1',
      'a2',
      'b',
      'c',
      'c1',
    ]);
    expect(parents(run(before, { type: 'outdent', id: 'c1' }))).toEqual([
      null,
      'a',
      'a',
      null,
      null,
      null,
    ]);
    expect(canOutdent(before, 'a')).toBe(false);
    expect(canOutdent(before, 'a1')).toBe(true);
    expect(run(before, { type: 'outdent', id: 'a' })).toBe(before);
  });

  it('never leaves more than two levels, whatever the order of the changes', () => {
    let state = sample();
    const actions: TreeAction[] = [
      { type: 'indent', id: 'b' },
      { type: 'outdent', id: 'a1' },
      { type: 'indent', id: 'a1' },
      { type: 'indent', id: 'c' },
      { type: 'outdent', id: 'a' },
      { type: 'move', id: 'b', by: -1 },
    ];
    for (const action of actions) {
      state = treeReducer(state, action);
      const ids = new Set(state.items.map((entry) => entry.id));
      for (const entry of state.items) {
        if (entry.parentId === null) continue;
        expect(state.items.find((other) => other.id === entry.parentId)?.parentId).toBeNull();
        expect(ids.has(entry.parentId)).toBe(true);
      }
      // A child always follows its parent or a sibling.
      const firstChild = state.items.findIndex((entry) => entry.parentId !== null);
      if (firstChild !== -1) expect(state.items[0]!.parentId).toBeNull();
    }
  });
});

describe('reset', () => {
  it('starts over from a loaded menu', () => {
    const state = run(
      sample(),
      { type: 'remove', id: 'a' },
      {
        type: 'reset',
        menu: { version: 9, items: [{ ...item('x'), position: 0, state: null, page: null }] },
      },
    );

    expect(state).toEqual({ items: [item('x')], baseVersion: 9, dirty: false });
  });
});

describe('toSaveInput', () => {
  it('sends the version and every item with positions counted among its siblings', () => {
    const input = toSaveInput(sample());

    expect(input.version).toBe(4);
    expect(input.items.map((entry) => [entry.id, entry.parentId, entry.position])).toEqual([
      ['a', null, 0],
      ['a1', 'a', 0],
      ['a2', 'a', 1],
      ['b', null, 1],
      ['c', null, 2],
      ['c1', 'c', 0],
    ]);
    expect(input.items[0]).toEqual({
      id: 'a',
      parentId: null,
      position: 0,
      label: 'A',
      target: NONE,
    });
  });

  it('follows the changes', () => {
    const input = toSaveInput(
      run(sample(), { type: 'move', id: 'c', by: -1 }, { type: 'remove', id: 'a1' }),
    );

    expect(input.items.map((entry) => [entry.id, entry.position])).toEqual([
      ['a', 0],
      ['a2', 0],
      ['c', 1],
      ['c1', 0],
      ['b', 2],
    ]);
  });
});

describe('problemsOf', () => {
  it('finds nothing wrong with a valid menu', () => {
    expect(problemsOf(sample().items).size).toBe(0);
    expect(
      problemsOf([
        item('a', null, { type: 'page', pageId: 'p' }),
        item('b', null, { type: 'url', url: 'https://example.com' }),
        item('c', null, { type: 'route', route: 'login' }),
      ]).size,
    ).toBe(0);
  });

  it('flags a blank or too long label', () => {
    const items = [
      { ...item('a'), label: '   ' },
      { ...item('b'), label: 'é'.repeat(61) },
      { ...item('c'), label: 'é'.repeat(60) },
    ];

    const problems = problemsOf(items);

    expect(problems.get('a')).toEqual({ label: 'Saisissez un libellé.' });
    expect(problems.get('b')).toEqual({ label: 'Le libellé ne doit pas dépasser 60 caractères.' });
    expect(problems.has('c')).toBe(false);
  });

  it('flags an address that is not http or https, and a page that is not chosen', () => {
    const problems = problemsOf([
      item('a', null, { type: 'url', url: '' }),
      item('b', null, { type: 'url', url: 'javascript:alert(1)' }),
      item('c', null, { type: 'url', url: 'example.com' }),
      item('d', null, { type: 'page', pageId: null }),
    ]);

    for (const id of ['a', 'b', 'c']) {
      expect(problems.get(id)?.target, id).toBe(
        'Saisissez une adresse complète, commençant par http:// ou https://.',
      );
    }
    expect(problems.get('d')?.target).toBe('Choisissez une page.');
  });
});
