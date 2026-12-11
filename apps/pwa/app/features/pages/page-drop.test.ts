import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  currentPlacement,
  descendantIds,
  moveEffects,
  projectDrop,
} from './page-drop';

const INDENT = 24;

const node = (
  id: string,
  parentId: string | null,
  depth: number,
  overrides = {},
): PageTreeItem => ({
  id,
  title: id,
  path: id === 'home' ? '' : `${id}`,
  parentId,
  depth,
  publicationStatus: 'published',
  publicationStartDate: null,
  publicationEndDate: null,
  scopeMode: 'inherit',
  minRole: null,
  effective: { scopeId: null, minRole: 'public' },
  hasChildren: false,
  canPublish: true,
  canDelete: true,
  canMoveUp: true,
  canMoveDown: true,
  ...overrides,
});

/**
 * home
 * club
 *   teams
 *     u13
 *   history
 * news
 * shop
 */
const tree = () => [
  node('home', null, 1),
  node('club', null, 1),
  node('teams', 'club', 2, { path: 'club/teams' }),
  node('u13', 'teams', 3, { path: 'club/teams/u13' }),
  node('history', 'club', 2, { path: 'club/history' }),
  node('news', null, 1),
  node('shop', null, 1),
];

const ids = (items: PageTreeItem[]) => items.map((entry) => entry.id);
const depths = (items: PageTreeItem[]) => items.map((entry) => entry.depth);

describe('descendantIds', () => {
  it('is the rows right under a page, at any depth', () => {
    expect([...descendantIds(tree(), 'club')]).toEqual(['teams', 'u13', 'history']);
    expect([...descendantIds(tree(), 'teams')]).toEqual(['u13']);
    expect([...descendantIds(tree(), 'shop')]).toEqual([]);
    expect([...descendantIds(tree(), 'unknown')]).toEqual([]);
  });
});

describe('currentPlacement', () => {
  it('gives the parent and the previous sibling, and none for the first of its level', () => {
    const items = tree();

    expect(currentPlacement(items, 'history')).toEqual({ parentId: 'club', afterId: 'teams' });
    expect(currentPlacement(items, 'teams')).toEqual({ parentId: 'club', afterId: null });
    expect(currentPlacement(items, 'u13')).toEqual({ parentId: 'teams', afterId: null });
    expect(currentPlacement(items, 'news')).toEqual({ parentId: null, afterId: 'club' });
  });

  it('does not count the home page as a previous sibling', () => {
    expect(currentPlacement(tree(), 'club')).toEqual({ parentId: null, afterId: null });
  });
});

describe('projectDrop', () => {
  it('drops on the same level with no sideways drag', () => {
    // `shop` dropped on `news` goes above it, after the last page of the root level before.
    expect(projectDrop(tree(), 'shop', 'news', 0, INDENT)).toEqual({
      parentId: null,
      afterId: 'club',
      depth: 1,
    });
  });

  it('turns a sideways drag into one level for each indent, within what fits', () => {
    const drop = (offsetX: number) => projectDrop(tree(), 'shop', 'news', offsetX, INDENT);

    // Under `history` (level 2): after it, in `club`.
    expect(drop(INDENT)).toEqual({ parentId: 'club', afterId: 'history', depth: 2 });
    // Level 3 under `history`, which has no child yet.
    expect(drop(2 * INDENT)).toEqual({ parentId: 'history', afterId: null, depth: 3 });
    // Never deeper than 3, nor than one under the row above.
    expect(drop(10 * INDENT)).toEqual({ parentId: 'history', afterId: null, depth: 3 });
    // A drag to the left goes back to the root.
    expect(drop(-5 * INDENT)).toEqual({ parentId: null, afterId: 'club', depth: 1 });
  });

  it('keeps a page under its parent when the row below is one of its children', () => {
    // Dropped right above `teams`: it can only be the first child of `club`.
    expect(projectDrop(tree(), 'news', 'teams', 0, INDENT)).toEqual({
      parentId: 'club',
      afterId: null,
      depth: 2,
    });
  });

  it('moves the page with what is under it, and counts those levels against the limit', () => {
    // `club` takes 3 levels: it can only stay at the root.
    expect(projectDrop(tree(), 'club', 'news', 10 * INDENT, INDENT)).toEqual({
      parentId: null,
      afterId: 'news',
      depth: 1,
    });
    // A page with one child takes 2 levels and may go under a root page, not under a level 2 one.
    const items = [...tree(), node('x', null, 1), node('y', 'x', 2)];
    expect(projectDrop(items, 'x', 'u13', 0, INDENT)).toBeNull();
    expect(projectDrop(items, 'x', 'news', INDENT, INDENT)).toEqual({
      parentId: 'club',
      afterId: 'history',
      depth: 2,
    });
  });

  it('drops a page first when it goes right under the home page', () => {
    expect(projectDrop(tree(), 'news', 'club', 0, INDENT)).toEqual({
      parentId: null,
      afterId: null,
      depth: 1,
    });
  });

  it('gives nothing for the home page, above the home page, or over its own descendants', () => {
    expect(projectDrop(tree(), 'home', 'club', 0, INDENT)).toBeNull();
    expect(projectDrop(tree(), 'news', 'home', 0, INDENT)).toBeNull();
    expect(projectDrop(tree(), 'club', 'teams', 0, INDENT)).toBeNull();
    expect(projectDrop(tree(), 'unknown', 'club', 0, INDENT)).toBeNull();
    expect(projectDrop(tree(), 'news', 'unknown', 0, INDENT)).toBeNull();
  });

  it('lets a page go first when the person cannot see the home page', () => {
    const items = tree().slice(1);
    expect(projectDrop(items, 'news', 'club', 0, INDENT)).toEqual({
      parentId: null,
      afterId: null,
      depth: 1,
    });
  });
});

describe('applyPlacement', () => {
  it('puts a page first under a parent', () => {
    const items = applyPlacement(tree(), 'news', { parentId: 'club', afterId: null });

    expect(ids(items)).toEqual(['home', 'club', 'news', 'teams', 'u13', 'history', 'shop']);
    expect(items.find((entry) => entry.id === 'news')).toMatchObject({
      parentId: 'club',
      depth: 2,
    });
  });

  it('puts a page with what is under it after a sibling and what is under that sibling', () => {
    const items = applyPlacement(tree(), 'shop', { parentId: 'club', afterId: 'teams' });

    expect(ids(items)).toEqual(['home', 'club', 'teams', 'u13', 'shop', 'history', 'news']);
    expect(depths(items)).toEqual([1, 1, 2, 3, 2, 2, 1]);
  });

  it('moves a subtree and shifts its levels', () => {
    const items = applyPlacement(tree(), 'teams', { parentId: 'news', afterId: null });

    expect(ids(items)).toEqual(['home', 'club', 'history', 'news', 'teams', 'u13', 'shop']);
    expect(depths(items)).toEqual([1, 1, 2, 1, 2, 3, 1]);
    expect(items.find((entry) => entry.id === 'teams')?.parentId).toBe('news');

    const up = applyPlacement(tree(), 'u13', { parentId: null, afterId: null });
    expect(ids(up)).toEqual(['home', 'u13', 'club', 'teams', 'history', 'news', 'shop']);
    expect(up.find((entry) => entry.id === 'u13')).toMatchObject({ parentId: null, depth: 1 });
  });

  it('puts a root page first after the home page, or last after a sibling', () => {
    expect(ids(applyPlacement(tree(), 'shop', { parentId: null, afterId: null }))).toEqual([
      'home',
      'shop',
      'club',
      'teams',
      'u13',
      'history',
      'news',
    ]);
    expect(ids(applyPlacement(tree(), 'club', { parentId: null, afterId: 'shop' }))).toEqual([
      'home',
      'news',
      'shop',
      'club',
      'teams',
      'u13',
      'history',
    ]);
  });

  it('leaves the list as it is for a page or an anchor it does not know', () => {
    expect(ids(applyPlacement(tree(), 'unknown', { parentId: null, afterId: null }))).toEqual(
      ids(tree()),
    );
    expect(ids(applyPlacement(tree(), 'news', { parentId: null, afterId: 'unknown' }))).toEqual(
      ids(tree()),
    );
    expect(ids(applyPlacement(tree(), 'news', { parentId: 'unknown', afterId: null }))).toEqual(
      ids(tree()),
    );
  });

  it('does not change the list it is given', () => {
    const items = tree();
    applyPlacement(items, 'news', { parentId: 'club', afterId: null });
    expect(ids(items)).toEqual(ids(tree()));
  });
});

describe('moveEffects', () => {
  it('gives the old and the new address, with the slug of the page kept', () => {
    expect(moveEffects(tree(), 'teams', { parentId: 'news', afterId: null })).toMatchObject({
      from: 'club/teams',
      to: 'news/teams',
      redirects: true,
    });
    expect(moveEffects(tree(), 'teams', { parentId: null, afterId: null }).to).toBe('teams');
  });

  it('leaves no redirect for a draft', () => {
    const items = tree().map((entry) =>
      entry.id === 'teams' ? { ...entry, publicationStatus: 'draft' as const } : entry,
    );
    expect(moveEffects(items, 'teams', { parentId: 'news', afterId: null }).redirects).toBe(false);
  });

  it('says when the inherited scope or audience changes, and only for what is inherited', () => {
    const items = tree().map((entry) => {
      if (entry.id === 'club') {
        return { ...entry, effective: { scopeId: 's1', minRole: 'member' as const } };
      }
      return entry;
    });
    const toRoot = { parentId: null, afterId: null };

    expect(moveEffects(items, 'teams', toRoot)).toMatchObject({
      scopeChanges: true,
      audienceChanges: true,
    });
    // Its own scope and role stay with the page.
    const own = items.map((entry) =>
      entry.id === 'teams'
        ? { ...entry, scopeMode: 'scope' as const, minRole: 'manager' as const }
        : entry,
    );
    expect(moveEffects(own, 'teams', toRoot)).toMatchObject({
      scopeChanges: false,
      audienceChanges: false,
    });
    // Between two parents that give the same, nothing changes.
    expect(moveEffects(tree(), 'teams', { parentId: 'news', afterId: null })).toMatchObject({
      scopeChanges: false,
      audienceChanges: false,
    });
  });
});
