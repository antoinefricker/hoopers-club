import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import { describe, expect, it } from 'vitest';

import { applyPlacement, currentPlacement, moveEffects, projectDrop } from './page-drop';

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

// The projection and the placement are covered in `~/lib/tree-drop.test.ts`: here is what the page
// tree adds, which is 3 levels and a home page that stays first and fixed.

describe('currentPlacement', () => {
  it('does not count the home page as a previous sibling', () => {
    expect(currentPlacement(tree(), 'club')).toEqual({ parentId: null, afterId: null });
    expect(currentPlacement(tree(), 'news')).toEqual({ parentId: null, afterId: 'club' });
  });
});

describe('projectDrop', () => {
  it('goes at most 3 levels deep', () => {
    expect(projectDrop(tree(), 'shop', 'news', 10 * INDENT, INDENT)).toEqual({
      parentId: 'history',
      afterId: null,
      depth: 3,
    });
  });

  it('drops a page first when it goes right under the home page', () => {
    expect(projectDrop(tree(), 'news', 'club', 0, INDENT)).toEqual({
      parentId: null,
      afterId: null,
      depth: 1,
    });
  });

  it('gives nothing for the home page, or above the home page', () => {
    expect(projectDrop(tree(), 'home', 'club', 0, INDENT)).toBeNull();
    expect(projectDrop(tree(), 'news', 'home', 0, INDENT)).toBeNull();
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
  it('puts a root page first after the home page', () => {
    expect(ids(applyPlacement(tree(), 'shop', { parentId: null, afterId: null }))).toEqual([
      'home',
      'shop',
      'club',
      'teams',
      'u13',
      'history',
      'news',
    ]);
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
