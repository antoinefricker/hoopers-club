import type { MenuTarget } from '@hoopers-club/core/menus/types';
import { describe, expect, it } from 'vitest';

import {
  canAddItem,
  canReposition,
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
      items: [{ ...item('a'), position: 0, state: null, page: null, post: null }],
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

describe('reposition', () => {
  const place = (
    state: TreeState,
    id: string,
    parentId: string | null,
    afterId: string | null,
  ): TreeState => treeReducer(state, { type: 'reposition', id, parentId, afterId });

  it('moves a root item with its children after another root item', () => {
    const state = place(sample(), 'a', null, 'b');

    expect(order(state)).toEqual(['b', 'a', 'a1', 'a2', 'c', 'c1']);
    expect(parents(state)).toEqual([null, null, 'a', 'a', null, 'c']);
    expect(state.dirty).toBe(true);
  });

  it('moves a root item first', () => {
    expect(order(place(sample(), 'c', null, null))).toEqual(['c', 'c1', 'a', 'a1', 'a2', 'b']);
  });

  it('moves a child among its own siblings', () => {
    expect(order(place(sample(), 'a2', 'a', null))).toEqual(['a', 'a2', 'a1', 'b', 'c', 'c1']);
  });

  it('moves a child under another root item, first or after one of its children', () => {
    const first = place(sample(), 'a1', 'c', null);
    expect(order(first)).toEqual(['a', 'a2', 'b', 'c', 'a1', 'c1']);
    expect(first.items.find((entry) => entry.id === 'a1')?.parentId).toBe('c');

    const last = place(sample(), 'a1', 'c', 'c1');
    expect(order(last)).toEqual(['a', 'a2', 'b', 'c', 'c1', 'a1']);
  });

  it('makes a root item a child of the root item above it', () => {
    const state = place(sample(), 'b', 'a', 'a2');

    expect(order(state)).toEqual(['a', 'a1', 'a2', 'b', 'c', 'c1']);
    expect(parents(state)).toEqual([null, 'a', 'a', 'a', null, 'c']);
  });

  it('brings a child back to the root, after its former parent and the children left under it', () => {
    const state = place(sample(), 'a1', null, 'a');

    expect(order(state)).toEqual(['a', 'a2', 'a1', 'b', 'c', 'c1']);
    expect(parents(state)).toEqual([null, 'a', null, null, null, 'c']);
  });

  it('does nothing, and keeps the menu clean, when the item is already there', () => {
    const before = sample();

    expect(place(before, 'a1', 'a', null)).toBe(before);
    expect(place(before, 'b', null, 'a')).toBe(before);
    expect(place(before, 'a', null, null)).toBe(before);
  });

  it('refuses what the rules of a menu refuse', () => {
    const before = sample();

    // An item that has children cannot become a child (a third level).
    expect(place(before, 'a', 'c', null)).toBe(before);
    // A child cannot get children.
    expect(place(before, 'b', 'a1', null)).toBe(before);
    // An item is not its own parent.
    expect(place(before, 'b', 'b', null)).toBe(before);
    // The anchor has to be a child of the parent, and not the item itself.
    expect(place(before, 'b', 'c', 'a1')).toBe(before);
    expect(place(before, 'b', null, 'a1')).toBe(before);
    expect(place(before, 'b', null, 'b')).toBe(before);
    // Unknown items.
    expect(place(before, 'x', null, null)).toBe(before);
    expect(place(before, 'b', 'x', null)).toBe(before);
    expect(place(before, 'b', null, 'x')).toBe(before);
  });

  it('tells what can be done with canReposition', () => {
    const before = sample();

    expect(canReposition(before, 'a1', { parentId: 'c', afterId: 'c1' })).toBe(true);
    expect(canReposition(before, 'a', { parentId: 'c', afterId: null })).toBe(false);
  });

  it('never leaves more than two levels, whatever the order of the changes', () => {
    let state = sample();
    const actions: TreeAction[] = [
      { type: 'reposition', id: 'b', parentId: 'a', afterId: 'a2' },
      { type: 'reposition', id: 'a1', parentId: null, afterId: 'a' },
      { type: 'reposition', id: 'a1', parentId: 'c', afterId: null },
      { type: 'reposition', id: 'c', parentId: 'a', afterId: null },
      { type: 'reposition', id: 'a', parentId: null, afterId: 'c' },
      { type: 'reposition', id: 'b', parentId: null, afterId: null },
    ];
    for (const action of actions) {
      state = treeReducer(state, action);
      for (const entry of state.items) {
        if (entry.parentId === null) continue;
        expect(state.items.find((other) => other.id === entry.parentId)?.parentId).toBeNull();
      }
      // A child always comes after its parent, and the list keeps every item.
      expect(state.items).toHaveLength(6);
      expect(state.items[0]!.parentId).toBeNull();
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
        menu: {
          version: 9,
          items: [{ ...item('x'), position: 0, state: null, page: null, post: null }],
        },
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
      run(
        sample(),
        { type: 'reposition', id: 'c', parentId: null, afterId: 'a' },
        { type: 'remove', id: 'a1' },
      ),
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
