import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  currentPlacement,
  descendantIds,
  projectDrop,
  type TreeOptions,
  type TreeRow,
} from './tree-drop';

const INDENT = 24;

const node = (id: string, parentId: string | null, depth: number): TreeRow => ({
  id,
  parentId,
  depth,
});

const ids = (rows: TreeRow[]) => rows.map((row) => row.id);
const depths = (rows: TreeRow[]) => rows.map((row) => row.depth);

/** Three levels. */
const THREE: TreeOptions<TreeRow> = { maxDepth: 3 };
/** Two levels, as in a menu. */
const TWO: TreeOptions<TreeRow> = { maxDepth: 2 };

/**
 * club
 *   teams
 *     u13
 *   history
 * news
 * shop
 */
const deep = () => [
  node('club', null, 1),
  node('teams', 'club', 2),
  node('u13', 'teams', 3),
  node('history', 'club', 2),
  node('news', null, 1),
  node('shop', null, 1),
];

/**
 * club
 *   teams
 *   history
 * news
 * shop
 */
const flat = () => [
  node('club', null, 1),
  node('teams', 'club', 2),
  node('history', 'club', 2),
  node('news', null, 1),
  node('shop', null, 1),
];

describe('descendantIds', () => {
  it('is the rows right under a row, at any depth', () => {
    expect([...descendantIds(deep(), 'club')]).toEqual(['teams', 'u13', 'history']);
    expect([...descendantIds(deep(), 'teams')]).toEqual(['u13']);
    expect([...descendantIds(deep(), 'shop')]).toEqual([]);
    expect([...descendantIds(deep(), 'unknown')]).toEqual([]);
  });
});

describe('currentPlacement', () => {
  it('gives the parent and the previous sibling, and none for the first of its level', () => {
    const items = deep();

    expect(currentPlacement(items, 'history')).toEqual({ parentId: 'club', afterId: 'teams' });
    expect(currentPlacement(items, 'teams')).toEqual({ parentId: 'club', afterId: null });
    expect(currentPlacement(items, 'u13')).toEqual({ parentId: 'teams', afterId: null });
    expect(currentPlacement(items, 'news')).toEqual({ parentId: null, afterId: 'club' });
    expect(currentPlacement(items, 'club')).toEqual({ parentId: null, afterId: null });
  });

  it('does not count a pinned row as a previous sibling', () => {
    const items = [node('home', null, 1), ...deep()];
    const isPinned = (row: TreeRow) => row.id === 'home';

    expect(currentPlacement(items, 'club', { isPinned })).toEqual({
      parentId: null,
      afterId: null,
    });
    expect(currentPlacement(items, 'club')).toEqual({ parentId: null, afterId: 'home' });
  });
});

describe.each([
  ['three levels', THREE],
  ['two levels', TWO],
])('projectDrop with %s', (_name, options) => {
  it('drops on the same level with no sideways drag', () => {
    // `shop` dropped on `news` goes above it, after the last root row before.
    expect(projectDrop(flat(), 'shop', 'news', 0, INDENT, options)).toEqual({
      parentId: null,
      afterId: 'club',
      depth: 1,
    });
  });

  it('turns a sideways drag into one level for each indent', () => {
    const drop = (offsetX: number) => projectDrop(flat(), 'shop', 'news', offsetX, INDENT, options);

    // Under `history` (level 2): after it, in `club`.
    expect(drop(INDENT)).toEqual({ parentId: 'club', afterId: 'history', depth: 2 });
    // A drag to the left goes back to the root.
    expect(drop(-5 * INDENT)).toEqual({ parentId: null, afterId: 'club', depth: 1 });
  });

  it('keeps a row under its parent when the row below is one of its children', () => {
    // Dropped right above `teams`: it can only be the first child of `club`.
    expect(projectDrop(flat(), 'news', 'teams', 0, INDENT, options)).toEqual({
      parentId: 'club',
      afterId: null,
      depth: 2,
    });
  });

  it('gives nothing over its own descendants, or for an unknown row', () => {
    expect(projectDrop(flat(), 'club', 'teams', 0, INDENT, options)).toBeNull();
    expect(projectDrop(flat(), 'unknown', 'club', 0, INDENT, options)).toBeNull();
    expect(projectDrop(flat(), 'news', 'unknown', 0, INDENT, options)).toBeNull();
  });
});

describe('projectDrop with three levels', () => {
  it('stops at the third level, and at one level under the row above', () => {
    const drop = (offsetX: number) => projectDrop(deep(), 'shop', 'news', offsetX, INDENT, THREE);

    expect(drop(2 * INDENT)).toEqual({ parentId: 'history', afterId: null, depth: 3 });
    expect(drop(10 * INDENT)).toEqual({ parentId: 'history', afterId: null, depth: 3 });
  });

  it('moves the row with what is under it, and counts those levels against the limit', () => {
    // `club` takes 3 levels: it can only stay at the root.
    expect(projectDrop(deep(), 'club', 'news', 10 * INDENT, INDENT, THREE)).toEqual({
      parentId: null,
      afterId: 'news',
      depth: 1,
    });
    // A row with one child takes 2 levels and may go under a root row, not under a level 2 one.
    const items = [...deep(), node('x', null, 1), node('y', 'x', 2)];
    expect(projectDrop(items, 'x', 'u13', 0, INDENT, THREE)).toBeNull();
    expect(projectDrop(items, 'x', 'news', INDENT, INDENT, THREE)).toEqual({
      parentId: 'club',
      afterId: 'history',
      depth: 2,
    });
  });
});

describe('projectDrop with two levels', () => {
  it('never goes below the second level', () => {
    expect(projectDrop(flat(), 'shop', 'news', 10 * INDENT, INDENT, TWO)).toEqual({
      parentId: 'club',
      afterId: 'history',
      depth: 2,
    });
    // Over a child, the row can only be one too, or none if the child above is the deepest.
    expect(projectDrop(flat(), 'shop', 'history', 10 * INDENT, INDENT, TWO)).toEqual({
      parentId: 'club',
      afterId: 'teams',
      depth: 2,
    });
  });

  it('keeps a row that has children at the root', () => {
    // `club` has two children: it cannot go under `news`, however far it is dragged.
    expect(projectDrop(flat(), 'club', 'news', 10 * INDENT, INDENT, TWO)).toEqual({
      parentId: null,
      afterId: 'news',
      depth: 1,
    });
    // A row with a child cannot go between two children of another row either.
    const items = [...flat(), node('x', null, 1), node('y', 'x', 2)];
    expect(projectDrop(items, 'x', 'history', 0, INDENT, TWO)).toBeNull();
  });

  it('lets a child go to the root, at the end of its group or in the next one', () => {
    // At the end of its group: dragged left, `history` goes to the root after `club`.
    expect(projectDrop(flat(), 'history', 'history', -INDENT, INDENT, TWO)).toEqual({
      parentId: null,
      afterId: 'club',
      depth: 1,
    });
    // Dragged down onto the first row of the next group, a row lands after it: under it as its
    // first child when it stays at the second level, or at the root after it when dragged left.
    expect(projectDrop(flat(), 'teams', 'news', 0, INDENT, TWO)).toEqual({
      parentId: 'news',
      afterId: null,
      depth: 2,
    });
    expect(projectDrop(flat(), 'teams', 'news', -INDENT, INDENT, TWO)).toEqual({
      parentId: null,
      afterId: 'news',
      depth: 1,
    });
  });
});

describe('projectDrop with a pinned row', () => {
  const items = () => [node('home', null, 1), ...deep()];
  const options: TreeOptions<TreeRow> = { maxDepth: 3, isPinned: (row) => row.id === 'home' };

  it('drops a row first when it goes right under the pinned row', () => {
    expect(projectDrop(items(), 'news', 'club', 0, INDENT, options)).toEqual({
      parentId: null,
      afterId: null,
      depth: 1,
    });
  });

  it('gives nothing for the pinned row, or above it', () => {
    expect(projectDrop(items(), 'home', 'club', 0, INDENT, options)).toBeNull();
    expect(projectDrop(items(), 'news', 'home', 0, INDENT, options)).toBeNull();
  });

  it('lets a row go first when there is no pinned row in the list', () => {
    expect(projectDrop(deep(), 'news', 'club', 0, INDENT, options)).toEqual({
      parentId: null,
      afterId: null,
      depth: 1,
    });
  });
});

describe('applyPlacement', () => {
  it('puts a row first under a parent', () => {
    const items = applyPlacement(deep(), 'news', { parentId: 'club', afterId: null });

    expect(ids(items)).toEqual(['club', 'news', 'teams', 'u13', 'history', 'shop']);
    expect(items.find((row) => row.id === 'news')).toMatchObject({ parentId: 'club', depth: 2 });
  });

  it('puts a row with what is under it after a sibling and what is under that sibling', () => {
    const items = applyPlacement(deep(), 'shop', { parentId: 'club', afterId: 'teams' });

    expect(ids(items)).toEqual(['club', 'teams', 'u13', 'shop', 'history', 'news']);
    expect(depths(items)).toEqual([1, 2, 3, 2, 2, 1]);
  });

  it('moves a subtree and shifts its levels', () => {
    const items = applyPlacement(deep(), 'teams', { parentId: 'news', afterId: null });

    expect(ids(items)).toEqual(['club', 'history', 'news', 'teams', 'u13', 'shop']);
    expect(depths(items)).toEqual([1, 2, 1, 2, 3, 1]);
    expect(items.find((row) => row.id === 'teams')?.parentId).toBe('news');

    const up = applyPlacement(deep(), 'u13', { parentId: null, afterId: null });
    expect(ids(up)).toEqual(['u13', 'club', 'teams', 'history', 'news', 'shop']);
    expect(up.find((row) => row.id === 'u13')).toMatchObject({ parentId: null, depth: 1 });
  });

  it('puts a root row first, after the pinned row if there is one, or last after a sibling', () => {
    const isPinned = (row: TreeRow) => row.id === 'home';
    const items = [node('home', null, 1), ...deep()];

    expect(ids(applyPlacement(deep(), 'shop', { parentId: null, afterId: null }))).toEqual([
      'shop',
      'club',
      'teams',
      'u13',
      'history',
      'news',
    ]);
    expect(
      ids(applyPlacement(items, 'shop', { parentId: null, afterId: null }, { isPinned })),
    ).toEqual(['home', 'shop', 'club', 'teams', 'u13', 'history', 'news']);
    expect(ids(applyPlacement(deep(), 'club', { parentId: null, afterId: 'shop' }))).toEqual([
      'news',
      'shop',
      'club',
      'teams',
      'u13',
      'history',
    ]);
  });

  it('leaves the list as it is for a row or an anchor it does not know', () => {
    expect(ids(applyPlacement(deep(), 'unknown', { parentId: null, afterId: null }))).toEqual(
      ids(deep()),
    );
    expect(ids(applyPlacement(deep(), 'news', { parentId: null, afterId: 'unknown' }))).toEqual(
      ids(deep()),
    );
    expect(ids(applyPlacement(deep(), 'news', { parentId: 'unknown', afterId: null }))).toEqual(
      ids(deep()),
    );
  });

  it('does not change the list it is given', () => {
    const items = deep();
    applyPlacement(items, 'news', { parentId: 'club', afterId: null });
    expect(ids(items)).toEqual(ids(deep()));
  });
});
