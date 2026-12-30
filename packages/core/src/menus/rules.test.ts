import { describe, expect, it } from 'vitest';

import type { Actor, Assignment } from '../access/types';
import { isPubliclyVisible } from '../pages/rules';
import { indexPages } from '../pages/tree';
import type { PageRecord } from '../pages/types';
import type { PostNode } from '../posts/types';
import {
  buildMenuTree,
  BUILT_IN_ROUTES,
  canManageMenus,
  isTargetVisible,
  isUrlTargetAllowed,
  MAX_ITEMS_PER_MENU,
  pageStateOf,
  validateTree,
  type VisibilityContext,
  visibleMenuTree,
} from './rules';
import type { MenuItemNode, MenuTarget } from './types';

const NOW = new Date('2026-06-15T12:00:00Z');
const SCOPE = '00000000-0000-4000-8000-0000000000aa';

function actorWith(...assignments: Assignment[]): Actor {
  return { userId: 'user-1', assignments };
}
const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });
const scoped = (role: Assignment['role']): Assignment => ({ role, scopeId: SCOPE });

describe('canManageMenus', () => {
  it.each(['manager', 'admin'] as const)('allows a global %s', (role) => {
    expect(canManageMenus(actorWith(global(role)))).toBe(true);
  });

  it.each(['editor', 'member'] as const)('refuses a global %s', (role) => {
    expect(canManageMenus(actorWith(global(role)))).toBe(false);
  });

  it('refuses a viewer, who holds no assignment', () => {
    expect(canManageMenus(actorWith())).toBe(false);
  });

  it.each(['manager', 'editor'] as const)('refuses a %s limited to a scope', (role) => {
    expect(canManageMenus(actorWith(scoped(role)))).toBe(false);
  });

  it('refuses a global editor who is a manager of a scope only', () => {
    expect(canManageMenus(actorWith(global('editor'), scoped('manager')))).toBe(false);
  });
});

describe('isUrlTargetAllowed', () => {
  it.each(['https://example.com', 'http://example.com/a?b=c#d', 'https://example.com:8443/x'])(
    'allows %s',
    (url) => {
      expect(isUrlTargetAllowed(url)).toBe(true);
    },
  );

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://example.com',
    'mailto:a@b.fr',
    'example.com',
    '//example.com',
    '/page',
    '',
  ])('refuses %j', (url) => {
    expect(isUrlTargetAllowed(url)).toBe(false);
  });

  it('refuses an address longer than 2048 characters', () => {
    expect(isUrlTargetAllowed(`https://example.com/${'a'.repeat(2048)}`)).toBe(false);
    expect(isUrlTargetAllowed(`https://example.com/${'a'.repeat(2000)}`)).toBe(true);
  });
});

const NONE: MenuTarget = { type: 'none' };
let counter = 0;
function item(overrides: Partial<MenuItemNode> & { id: string }): MenuItemNode {
  counter += 1;
  return { parentId: null, position: counter, label: overrides.id, target: NONE, ...overrides };
}

describe('validateTree', () => {
  it('accepts an empty menu, roots and children', () => {
    expect(validateTree([])).toEqual({ ok: true });
    expect(
      validateTree([
        item({ id: 'a', position: 0 }),
        item({ id: 'b', position: 1 }),
        item({ id: 'a1', parentId: 'a', position: 0 }),
        item({ id: 'a2', parentId: 'a', position: 1 }),
        item({ id: 'b1', parentId: 'b', position: 0 }),
      ]),
    ).toEqual({ ok: true });
  });

  it('refuses three levels', () => {
    expect(
      validateTree([
        item({ id: 'a', position: 0 }),
        item({ id: 'b', parentId: 'a', position: 0 }),
        item({ id: 'c', parentId: 'b', position: 0 }),
      ]),
    ).toEqual({ ok: false, problem: 'too_deep' });
  });

  it('refuses an orphan', () => {
    expect(validateTree([item({ id: 'a', parentId: 'ghost', position: 0 })])).toEqual({
      ok: false,
      problem: 'unknown_parent',
    });
  });

  it('refuses an item that is its own parent and a loop', () => {
    expect(validateTree([item({ id: 'a', parentId: 'a', position: 0 })])).toEqual({
      ok: false,
      problem: 'cycle',
    });
    expect(
      validateTree([
        item({ id: 'a', parentId: 'b', position: 0 }),
        item({ id: 'b', parentId: 'a', position: 0 }),
      ]),
    ).toEqual({ ok: false, problem: 'cycle' });
  });

  it('refuses a repeated id', () => {
    expect(validateTree([item({ id: 'a', position: 0 }), item({ id: 'a', position: 1 })])).toEqual({
      ok: false,
      problem: 'duplicate_id',
    });
  });

  it('accepts 50 items and refuses 51', () => {
    const make = (count: number) =>
      Array.from({ length: count }, (_, position) => item({ id: `i${position}`, position }));
    expect(MAX_ITEMS_PER_MENU).toBe(50);
    expect(validateTree(make(50))).toEqual({ ok: true });
    expect(validateTree(make(51))).toEqual({ ok: false, problem: 'too_many_items' });
  });

  it('refuses a position that is negative or not a whole number', () => {
    expect(validateTree([item({ id: 'a', position: -1 })])).toEqual({
      ok: false,
      problem: 'bad_position',
    });
    expect(validateTree([item({ id: 'a', position: 1.5 })])).toEqual({
      ok: false,
      problem: 'bad_position',
    });
  });

  it('refuses two siblings with one position, at the root too, but not across parents', () => {
    expect(validateTree([item({ id: 'a', position: 0 }), item({ id: 'b', position: 0 })])).toEqual({
      ok: false,
      problem: 'duplicate_position',
    });
    expect(
      validateTree([
        item({ id: 'a', position: 0 }),
        item({ id: 'b', position: 1 }),
        item({ id: 'a1', parentId: 'a', position: 0 }),
        item({ id: 'b1', parentId: 'b', position: 0 }),
      ]),
    ).toEqual({ ok: true });
  });
});

describe('buildMenuTree', () => {
  it('orders siblings by position at both levels', () => {
    const tree = buildMenuTree([
      item({ id: 'b', position: 1 }),
      item({ id: 'a', position: 0 }),
      item({ id: 'a2', parentId: 'a', position: 1 }),
      item({ id: 'a1', parentId: 'a', position: 0 }),
    ]);

    expect(tree.map((node) => node.item.id)).toEqual(['a', 'b']);
    expect(tree[0]!.children.map((node) => node.item.id)).toEqual(['a1', 'a2']);
    expect(tree[1]!.children).toEqual([]);
  });
});

// Pages for the visibility tests. `override` sets what the case is about.
function page(id: string, override: Partial<PageRecord> = {}): PageRecord {
  return {
    id,
    parentId: null,
    slug: id,
    path: id,
    scopeMode: 'inherit',
    scopeIds: [],
    minRole: null,
    publicationStatus: 'published',
    publicationStartDate: null,
    publicationEndDate: null,
    createdBy: null,
    layoutId: `layout-${id}`,
    position: 0,
    title: id,
    seoTitle: null,
    seoDescription: null,
    seoImageId: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...override,
  };
}

const DAY = 24 * 60 * 60 * 1000;
const pages = indexPages([
  page('open'),
  page('draft', { publicationStatus: 'draft' }),
  page('withdrawn', { publicationStatus: 'withdrawn' }),
  page('upcoming', { publicationStartDate: new Date(NOW.getTime() + DAY) }),
  page('expired', { publicationEndDate: new Date(NOW.getTime() - DAY) }),
  page('members', { minRole: 'member' }),
  page('managers', { minRole: 'manager' }),
  page('parent', { minRole: 'member' }),
  page('child', { parentId: 'parent', path: 'parent/child' }),
]);

function post(id: string, override: Partial<PostNode> = {}): PostNode {
  return {
    id,
    slug: id,
    scopeIds: [],
    minRole: 'public',
    publicationStatus: 'published',
    publicationStartDate: new Date(NOW.getTime() - DAY),
    publicationEndDate: null,
    createdBy: null,
    ...override,
  };
}

const posts = new Map(
  [
    post('open'),
    post('draft', { publicationStatus: 'draft', publicationStartDate: null }),
    post('withdrawn', { publicationStatus: 'withdrawn' }),
    post('upcoming', { publicationStartDate: new Date(NOW.getTime() + DAY) }),
    post('expired', { publicationEndDate: new Date(NOW.getTime() - DAY) }),
    post('members', { minRole: 'member' }),
    post('scoped', { minRole: 'member', scopeIds: [SCOPE] }),
  ].map((entry) => [entry.id, entry]),
);

const visitor: VisibilityContext = { pages, posts, viewer: null, now: NOW };
const viewer: VisibilityContext = { pages, posts, viewer: actorWith(), now: NOW };
const member: VisibilityContext = { pages, posts, viewer: actorWith(global('member')), now: NOW };
const editor: VisibilityContext = { pages, posts, viewer: actorWith(global('editor')), now: NOW };
const scopedMember: VisibilityContext = {
  pages,
  posts,
  viewer: actorWith(scoped('member')),
  now: NOW,
};
const toPost = (postId: string | null): MenuTarget => ({ type: 'post', postId });

const toPage = (pageId: string | null): MenuTarget => ({ type: 'page', pageId });

describe('isTargetVisible', () => {
  it('shows a published page to everyone', () => {
    expect(isTargetVisible(toPage('open'), visitor)).toBe(true);
    expect(isTargetVisible(toPage('open'), viewer)).toBe(true);
  });

  it.each(['draft', 'withdrawn', 'upcoming', 'expired'])(
    'hides the page %s, even from an editor',
    (id) => {
      expect(isTargetVisible(toPage(id), visitor)).toBe(false);
      expect(isTargetVisible(toPage(id), editor)).toBe(false);
    },
  );

  it('shows a page when the viewer has the role it needs', () => {
    expect(isTargetVisible(toPage('members'), visitor)).toBe(false);
    expect(isTargetVisible(toPage('members'), viewer)).toBe(false);
    expect(isTargetVisible(toPage('members'), member)).toBe(true);
    expect(isTargetVisible(toPage('managers'), editor)).toBe(false);
  });

  it('follows the role of an ancestor', () => {
    expect(isTargetVisible(toPage('child'), visitor)).toBe(false);
    expect(isTargetVisible(toPage('child'), member)).toBe(true);
  });

  it('hides a page that was deleted or does not exist', () => {
    expect(isTargetVisible(toPage(null), editor)).toBe(false);
    expect(isTargetVisible(toPage('ghost'), editor)).toBe(false);
  });

  it('shows a public post to everyone', () => {
    expect(isTargetVisible(toPost('open'), visitor)).toBe(true);
    expect(isTargetVisible(toPost('open'), viewer)).toBe(true);
  });

  it.each(['draft', 'withdrawn', 'upcoming', 'expired'])(
    'hides the post %s, even from an editor',
    (id) => {
      expect(isTargetVisible(toPost(id), visitor)).toBe(false);
      expect(isTargetVisible(toPost(id), editor)).toBe(false);
    },
  );

  it('shows a restricted post to the viewers who have its role, on its scope', () => {
    expect(isTargetVisible(toPost('members'), visitor)).toBe(false);
    expect(isTargetVisible(toPost('members'), viewer)).toBe(false);
    expect(isTargetVisible(toPost('members'), member)).toBe(true);
    expect(isTargetVisible(toPost('scoped'), member)).toBe(true);
    expect(isTargetVisible(toPost('scoped'), scopedMember)).toBe(true);
    expect(isTargetVisible(toPost('members'), scopedMember)).toBe(false);
  });

  it('hides a post that was deleted, does not exist, or is not loaded', () => {
    expect(isTargetVisible(toPost(null), editor)).toBe(false);
    expect(isTargetVisible(toPost('ghost'), editor)).toBe(false);
    expect(isTargetVisible(toPost('open'), { pages, viewer: null, now: NOW })).toBe(false);
  });

  it('shows the blog route to everyone', () => {
    const blog: MenuTarget = { type: 'route', route: 'blog' };
    expect(BUILT_IN_ROUTES.blog).toEqual({ path: '/blog', label: 'Blog', audience: 'everyone' });
    expect(isTargetVisible(blog, visitor)).toBe(true);
    expect(isTargetVisible(blog, member)).toBe(true);
  });

  it('always shows an external URL', () => {
    const url: MenuTarget = { type: 'url', url: 'https://example.com' };
    expect(isTargetVisible(url, visitor)).toBe(true);
    expect(isTargetVisible(url, member)).toBe(true);
  });

  it('shows a route to its audience', () => {
    const login: MenuTarget = { type: 'route', route: 'login' };
    const account: MenuTarget = { type: 'route', route: 'account' };
    expect(BUILT_IN_ROUTES.login.audience).toBe('signed_out');
    expect(isTargetVisible(login, visitor)).toBe(true);
    expect(isTargetVisible(login, viewer)).toBe(false);
    expect(isTargetVisible(account, visitor)).toBe(false);
    expect(isTargetVisible(account, viewer)).toBe(true);
  });
});

describe('visibleMenuTree', () => {
  const ids = (nodes: ReturnType<typeof visibleMenuTree>) =>
    nodes.map((node) => [node.item.id, node.children.map((child) => child.item.id)]);

  it('keeps the order and drops what is hidden', () => {
    const items = [
      item({ id: 'home', position: 0, target: toPage('open') }),
      item({ id: 'secret', position: 1, target: toPage('members') }),
      item({ id: 'site', position: 2, target: { type: 'url', url: 'https://example.com' } }),
    ];

    expect(ids(visibleMenuTree(items, visitor))).toEqual([
      ['home', []],
      ['site', []],
    ]);
    expect(ids(visibleMenuTree(items, member))).toEqual([
      ['home', []],
      ['secret', []],
      ['site', []],
    ]);
  });

  it('shows a heading only when a child shows', () => {
    const items = [
      item({ id: 'club', position: 0 }),
      item({ id: 'a', parentId: 'club', position: 0, target: toPage('members') }),
      item({ id: 'b', parentId: 'club', position: 1, target: toPage('open') }),
      item({ id: 'empty', position: 1 }),
      item({ id: 'closed', position: 2 }),
      item({ id: 'c', parentId: 'closed', position: 0, target: toPage('draft') }),
    ];

    expect(ids(visibleMenuTree(items, visitor))).toEqual([['club', ['b']]]);
    expect(ids(visibleMenuTree(items, member))).toEqual([['club', ['a', 'b']]]);
  });

  it('hides the children of a parent whose own target is hidden', () => {
    const items = [
      item({ id: 'parent', position: 0, target: toPage('members') }),
      item({ id: 'child', parentId: 'parent', position: 0, target: toPage('open') }),
    ];

    expect(ids(visibleMenuTree(items, visitor))).toEqual([]);
    expect(ids(visibleMenuTree(items, member))).toEqual([['parent', ['child']]]);
  });

  it('shows a parent with a target even when none of its children show', () => {
    const items = [
      item({ id: 'parent', position: 0, target: toPage('open') }),
      item({ id: 'child', parentId: 'parent', position: 0, target: toPage('draft') }),
    ];

    expect(ids(visibleMenuTree(items, visitor))).toEqual([['parent', []]]);
  });

  it('returns nothing for an empty menu', () => {
    expect(visibleMenuTree([], visitor)).toEqual([]);
  });
});

describe('pageStateOf', () => {
  const state = (override: Partial<PageRecord> | null) =>
    pageStateOf(override === null ? null : page('p', override), NOW);

  it('is ok for a page that is public now', () => {
    expect(state({})).toBe('ok');
    expect(
      state({
        publicationStartDate: new Date(NOW.getTime() - DAY),
        publicationEndDate: new Date(NOW.getTime() + DAY),
      }),
    ).toBe('ok');
  });

  it('says why a page is not public', () => {
    expect(state({ publicationStatus: 'draft' })).toBe('draft');
    expect(state({ publicationStatus: 'withdrawn' })).toBe('withdrawn');
    expect(state({ publicationStartDate: new Date(NOW.getTime() + DAY) })).toBe('scheduled');
    expect(state({ publicationEndDate: new Date(NOW.getTime() - DAY) })).toBe('expired');
  });

  it('puts the end at the moment the page stops being public', () => {
    expect(state({ publicationEndDate: NOW })).toBe('expired');
  });

  it('is deleted when there is no page', () => {
    expect(state(null)).toBe('deleted');
  });

  it('agrees with the visibility rule: ok exactly when the page is public', () => {
    for (const override of [
      {},
      { publicationStatus: 'draft' as const },
      { publicationStartDate: new Date(NOW.getTime() + DAY) },
      { publicationEndDate: new Date(NOW.getTime() - DAY) },
    ]) {
      const record = page('p', override);
      expect(pageStateOf(record, NOW) === 'ok').toBe(isPubliclyVisible(record, NOW));
    }
  });
});
