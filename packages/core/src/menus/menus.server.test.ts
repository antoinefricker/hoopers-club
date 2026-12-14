import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { getActor } from '../access/queries.server';
import type { Assignment } from '../access/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { lockMenus } from '../test-site-settings-lock';
import { MenuError, type MenuErrorCode } from './errors';
import { saveMenu } from './mutations.server';
import { getMenuForEditing, getMenuForViewer, hrefOf } from './queries.server';
import type { MenuItemNode, MenuKey, MenuTarget } from './types';

const { user, roleAssignments, scopes, pages, posts, layouts, menus, menuItems } = schema;

describe('hrefOf', () => {
  it('gives the path of a page, `/` for the home page, the address and the route path', () => {
    expect(hrefOf({ type: 'page', pageId: 'x' }, 'club/histoire')).toBe('/club/histoire');
    expect(hrefOf({ type: 'page', pageId: 'x' }, '')).toBe('/');
    expect(hrefOf({ type: 'url', url: 'https://example.com/a' }, null)).toBe(
      'https://example.com/a',
    );
    expect(hrefOf({ type: 'route', route: 'login' }, null)).toBe('/auth/connexion');
    expect(hrefOf({ type: 'route', route: 'account' }, null)).toBe('/compte');
    expect(hrefOf({ type: 'route', route: 'blog' }, null)).toBe('/blog');
    expect(hrefOf({ type: 'post', postId: 'x' }, null, 'mon-article')).toBe('/blog/mon-article');
    expect(hrefOf({ type: 'none' }, null)).toBeNull();
  });
});

type PageSeed = {
  status?: 'draft' | 'published' | 'withdrawn';
  start?: Date;
  end?: Date;
  minRole?: 'public' | 'viewer' | 'member' | 'editor' | 'manager' | 'admin';
};

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('menus (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  // The two menus are shared with the application: they are put back as they were found. The
  // posts tests also add an item to one of them, so this file holds the menus lock while it runs.
  let unlock: () => Promise<void>;
  let savedMenus: (typeof menus.$inferSelect)[];
  let savedItems: (typeof menuItems.$inferSelect)[];
  beforeAll(async () => {
    ({ db, close } = createDb());
    unlock = await lockMenus(db);
    savedMenus = await db.select().from(menus);
    savedItems = await db.select().from(menuItems);
    await db.delete(menuItems);
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;

  async function restoreMenus() {
    await db.delete(menuItems);
    // Parents first: an item can point to a parent of the same menu.
    for (const row of savedItems.filter((item) => item.parentId === null)) {
      await db.insert(menuItems).values(row);
    }
    for (const row of savedItems.filter((item) => item.parentId !== null)) {
      await db.insert(menuItems).values(row);
    }
    for (const row of savedMenus) {
      await db
        .update(menus)
        .set({ version: row.version, updatedAt: row.updatedAt, updatedBy: row.updatedBy })
        .where(eq(menus.id, row.id));
    }
  }

  afterAll(async () => {
    try {
      await cleanUpAfterTests(async () => {
        await db.delete(menuItems);
        await db.update(menus).set({ updatedBy: null });
        await db.delete(pages).where(like(pages.slug, `%-${suffix}`));
        await db.delete(posts).where(like(posts.slug, `%-${suffix}`));
        if (layoutIds.length > 0) await db.delete(layouts).where(inArray(layouts.id, layoutIds));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
        await restoreMenus();
      });
    } finally {
      await unlock();
      await close();
    }
  });

  afterEach(async () => {
    await db.delete(menuItems);
    await db.update(menus).set({ version: 1, updatedBy: null });
  });

  let accounts = 0;
  async function createUser(name: string, ...assignments: Assignment[]) {
    const id = label(`${name}-${++accounts}`);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    for (const assignment of assignments) {
      await db.insert(roleAssignments).values({ userId: id, ...assignment });
    }
    return id;
  }

  const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

  let scopeCounter = 0;
  async function createScope() {
    const name = label(`scope-${++scopeCounter}`);
    const [created] = await db.insert(scopes).values({ name, label: name }).returning();
    return created!.id;
  }

  const layoutIds: string[] = [];
  let pageCounter = 0;
  async function createPage(seed: PageSeed = {}) {
    const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
    layoutIds.push(layout!.id);
    const slug = label(`page-${++pageCounter}`);
    const [page] = await db
      .insert(pages)
      .values({
        layoutId: layout!.id,
        slug,
        path: slug,
        position: 0,
        title: slug,
        publicationStatus: seed.status ?? 'published',
        publicationStartDate: seed.start ?? null,
        publicationEndDate: seed.end ?? null,
        minRole: seed.minRole ?? null,
      })
      .returning();
    return page!;
  }

  let postCounter = 0;
  async function createPost(seed: PageSeed = {}) {
    const [layout] = await db.insert(layouts).values({ contentType: 'post' }).returning();
    layoutIds.push(layout!.id);
    const [post] = await db
      .insert(posts)
      .values({
        layoutId: layout!.id,
        slug: label(`post-${++postCounter}`),
        title: `Article ${postCounter}`,
        publicationStatus: seed.status ?? 'published',
        publicationStartDate: seed.start ?? new Date(Date.now() - 86_400_000),
        publicationEndDate: seed.end ?? null,
        minRole: seed.minRole ?? 'public',
      })
      .returning();
    return post!;
  }

  async function versionOf(key: MenuKey) {
    const [menu] = await db.select().from(menus).where(eq(menus.key, key));
    return menu!.version;
  }

  async function storedLabels(key: MenuKey) {
    const [menu] = await db.select().from(menus).where(eq(menus.key, key));
    const rows = await db.select().from(menuItems).where(eq(menuItems.menuId, menu!.id));
    return rows.map((row) => row.label).sort();
  }

  let itemCounter = 0;
  function node(
    labelText: string,
    target: MenuTarget = { type: 'none' },
    parent: MenuItemNode | null = null,
    position = itemCounter++,
  ): MenuItemNode {
    return { id: randomUUID(), parentId: parent?.id ?? null, position, label: labelText, target };
  }

  async function errorCodeOf(attempt: Promise<unknown>): Promise<MenuErrorCode> {
    try {
      await attempt;
    } catch (error) {
      if (error instanceof MenuError) return error.code;
      throw error;
    }
    throw new Error('The operation was accepted, but it should have been refused');
  }

  describe('saveMenu', () => {
    it('lets a global manager and a global admin save a tree and read it back in order', async () => {
      for (const role of ['manager', 'admin'] as const) {
        const actor = await createUser(role, global(role));
        const version = await versionOf('main');
        const club = node('Le club', { type: 'none' }, null, 1);
        const home = node('Accueil', { type: 'url', url: 'https://example.com' }, null, 0);
        const history = node('Histoire', { type: 'route', route: 'login' }, club, 1);
        const team = node('Équipes', { type: 'route', route: 'account' }, club, 0);

        const saved = await saveMenu(db, actor, 'main', {
          version,
          items: [history, team, club, home],
        });

        expect(saved.version).toBe(version + 1);
        expect(saved.items.map((item) => item.label)).toEqual([
          'Accueil',
          'Le club',
          'Équipes',
          'Histoire',
        ]);
        expect(saved.items.map((item) => item.parentId)).toEqual([null, null, club.id, club.id]);
        expect(saved.items[0]!.target).toEqual({ type: 'url', url: 'https://example.com' });
        // The pages to choose from are not compared: other test files create pages at the same time.
        const reread = await getMenuForEditing(
          db,
          { userId: actor, assignments: [global(role)] },
          'main',
        );
        expect(reread.items).toEqual(saved.items);
        expect(reread.version).toBe(saved.version);
      }
    });

    it('records who saved it and bumps the version on each save', async () => {
      const actor = await createUser('saver', global('manager'));
      await saveMenu(db, actor, 'footer', { version: 1, items: [] });
      await saveMenu(db, actor, 'footer', { version: 2, items: [] });

      const [menu] = await db.select().from(menus).where(eq(menus.key, 'footer'));
      expect(menu).toMatchObject({ version: 3, updatedBy: actor });
      // The other menu is not touched.
      expect(await versionOf('main')).toBe(1);
    });

    it('keeps the two menus apart', async () => {
      const actor = await createUser('apart', global('manager'));
      await saveMenu(db, actor, 'main', { version: 1, items: [node('Dans le principal')] });
      await saveMenu(db, actor, 'footer', { version: 1, items: [node('Dans le pied')] });

      expect(await storedLabels('main')).toEqual(['Dans le principal']);
      expect(await storedLabels('footer')).toEqual(['Dans le pied']);
    });

    it('keeps the ids of the items that stay, and applies renames, moves and removals', async () => {
      const actor = await createUser('editor-of-menu', global('manager'));
      const a = node('A', { type: 'none' }, null, 0);
      const b = node('B', { type: 'none' }, null, 1);
      const a1 = node('A1', { type: 'url', url: 'https://example.com/1' }, a, 0);
      const a2 = node('A2', { type: 'url', url: 'https://example.com/2' }, a, 1);
      await saveMenu(db, actor, 'main', { version: 1, items: [a, b, a1, a2] });

      // Rename A1, move A2 under B and then to the front, remove A, keep B first.
      const saved = await saveMenu(db, actor, 'main', {
        version: 2,
        items: [
          { ...b, position: 0 },
          { ...a1, label: 'A1 renommé', parentId: null, position: 1 },
          { ...a2, parentId: b.id, position: 0 },
        ],
      });

      expect(
        saved.items.map((item) => [item.id, item.label, item.parentId, item.position]),
      ).toEqual([
        [b.id, 'B', null, 0],
        [a2.id, 'A2', b.id, 0],
        [a1.id, 'A1 renommé', null, 1],
      ]);
      expect(await storedLabels('main')).toEqual(['A1 renommé', 'A2', 'B']);
    });

    it('keeps a child whose parent is removed in the same save', async () => {
      const actor = await createUser('reparent', global('manager'));
      const parent = node('Parent', { type: 'none' }, null, 0);
      const child = node('Enfant', { type: 'url', url: 'https://example.com' }, parent, 0);
      await saveMenu(db, actor, 'main', { version: 1, items: [parent, child] });

      await saveMenu(db, actor, 'main', {
        version: 2,
        items: [{ ...child, parentId: null, position: 0 }],
      });

      expect(await storedLabels('main')).toEqual(['Enfant']);
    });

    it('clears the columns that do not belong to the new target of an item', async () => {
      const actor = await createUser('retarget', global('manager'));
      const page = await createPage();
      const item = node('Lien', { type: 'page', pageId: page.id });
      await saveMenu(db, actor, 'main', { version: 1, items: [item] });

      await saveMenu(db, actor, 'main', {
        version: 2,
        items: [{ ...item, target: { type: 'url', url: 'https://example.com' } }],
      });

      const [row] = await db.select().from(menuItems);
      expect(row).toMatchObject({
        targetType: 'url',
        url: 'https://example.com',
        pageId: null,
        route: null,
      });
    });

    it('empties a menu', async () => {
      const actor = await createUser('empty', global('manager'));
      await saveMenu(db, actor, 'main', { version: 1, items: [node('A'), node('B')] });

      const saved = await saveMenu(db, actor, 'main', { version: 2, items: [] });

      expect(saved.items).toEqual([]);
      expect(await storedLabels('main')).toEqual([]);
    });

    it.each([
      ['an editor', [global('editor')]],
      ['a member', [global('member')]],
      ['a viewer', []],
      ['a manager of a scope', 'scoped-manager'],
      ['an editor of a scope', 'scoped-editor'],
    ] as const)('refuses %s with forbidden and changes nothing', async (_name, who) => {
      const scopeId =
        who === 'scoped-manager' || who === 'scoped-editor' ? await createScope() : null;
      const assignments: Assignment[] =
        who === 'scoped-manager'
          ? [{ role: 'manager', scopeId: scopeId! }]
          : who === 'scoped-editor'
            ? [{ role: 'editor', scopeId: scopeId! }]
            : [...who];
      const actor = await createUser('refused', ...assignments);

      expect(
        await errorCodeOf(saveMenu(db, actor, 'main', { version: 1, items: [node('X')] })),
      ).toBe('forbidden');
      expect(await storedLabels('main')).toEqual([]);
      expect(await versionOf('main')).toBe(1);
    });

    it('refuses an account that does not exist, and answers forbidden before reading the input', async () => {
      expect(await errorCodeOf(saveMenu(db, randomUUID(), 'main', { version: 1, items: [] }))).toBe(
        'forbidden',
      );
      const editor = await createUser('nosy', global('editor'));
      expect(await errorCodeOf(saveMenu(db, editor, 'main', { nonsense: true }))).toBe('forbidden');
      expect(await errorCodeOf(saveMenu(db, editor, 'sidebar', { version: 1, items: [] }))).toBe(
        'forbidden',
      );
    });

    it('refuses a menu that does not exist', async () => {
      const actor = await createUser('lost', global('manager'));
      expect(await errorCodeOf(saveMenu(db, actor, 'sidebar', { version: 1, items: [] }))).toBe(
        'not_found',
      );
    });

    it('refuses an old version and changes nothing', async () => {
      const actor = await createUser('late', global('manager'));
      await saveMenu(db, actor, 'main', { version: 1, items: [node('Premier')] });

      expect(
        await errorCodeOf(saveMenu(db, actor, 'main', { version: 1, items: [node('Second')] })),
      ).toBe('version_conflict');
      expect(
        await errorCodeOf(saveMenu(db, actor, 'main', { version: 9, items: [node('Second')] })),
      ).toBe('version_conflict');
      expect(await storedLabels('main')).toEqual(['Premier']);
      expect(await versionOf('main')).toBe(2);
    });

    it('lets one of two saves at once win, and refuses the other', async () => {
      const first = await createUser('racer-a', global('manager'));
      const second = await createUser('racer-b', global('manager'));

      const results = await Promise.allSettled([
        saveMenu(db, first, 'main', { version: 1, items: [node('Venu de A')] }),
        saveMenu(db, second, 'main', { version: 1, items: [node('Venu de B')] }),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const refused = results.find((result) => result.status === 'rejected');
      expect((refused as PromiseRejectedResult).reason).toMatchObject({ code: 'version_conflict' });
      expect(await storedLabels('main')).toHaveLength(1);
      expect(await versionOf('main')).toBe(2);
    });

    it('refuses an input that does not match the schema', async () => {
      const actor = await createUser('badinput', global('manager'));
      const bad = [
        { items: [] },
        { version: 1, items: [{ ...node('X'), label: '   ' }] },
        {
          version: 1,
          items: [{ ...node('X'), target: { type: 'url', url: 'javascript:alert(1)' } }],
        },
        { version: 1, items: [{ ...node('X'), id: 'not-a-uuid' }] },
        { version: 1, items: [], extra: 1 },
      ];
      for (const input of bad) {
        expect(await errorCodeOf(saveMenu(db, actor, 'main', input)), JSON.stringify(input)).toBe(
          'invalid_input',
        );
      }
      expect(await versionOf('main')).toBe(1);
    });

    it('refuses a tree that is not a menu and changes nothing', async () => {
      const actor = await createUser('badtree', global('manager'));
      const a = node('A', { type: 'none' }, null, 0);
      const b = node('B', { type: 'none' }, a, 0);
      const c = node('C', { type: 'none' }, b, 0);
      const tooMany = Array.from({ length: 51 }, (_, position) =>
        node(`I${position}`, undefined, null, position),
      );
      const cases: [string, MenuItemNode[]][] = [
        ['three levels', [a, b, c]],
        ['a missing parent', [{ ...b, parentId: randomUUID() }]],
        ['a repeated id', [a, { ...a, position: 1 }]],
        ['a repeated position', [a, { ...b, parentId: null, position: 0 }]],
        ['51 items', tooMany],
      ];

      for (const [name, items] of cases) {
        expect(await errorCodeOf(saveMenu(db, actor, 'main', { version: 1, items })), name).toBe(
          'invalid_tree',
        );
      }
      expect(await storedLabels('main')).toEqual([]);
      expect(await versionOf('main')).toBe(1);
    });

    it('refuses an item that already belongs to the other menu', async () => {
      const actor = await createUser('crossed', global('manager'));
      const item = node('Ici');
      await saveMenu(db, actor, 'main', { version: 1, items: [item] });

      expect(await errorCodeOf(saveMenu(db, actor, 'footer', { version: 1, items: [item] }))).toBe(
        'invalid_tree',
      );
      expect(await storedLabels('footer')).toEqual([]);
      expect(await storedLabels('main')).toEqual(['Ici']);
    });

    it('refuses a page that does not exist and leaves the stored menu as it was', async () => {
      const actor = await createUser('ghost', global('manager'));
      const kept = node('Gardé', { type: 'url', url: 'https://example.com' });
      await saveMenu(db, actor, 'main', { version: 1, items: [kept] });
      const page = await createPage();

      const attempt = saveMenu(db, actor, 'main', {
        version: 2,
        items: [
          { ...kept, label: 'Renommé' },
          node('Valide', { type: 'page', pageId: page.id }),
          node('Fantôme', { type: 'page', pageId: randomUUID() }),
        ],
      });

      expect(await errorCodeOf(attempt)).toBe('unknown_page');
      expect(await storedLabels('main')).toEqual(['Gardé']);
      expect(await versionOf('main')).toBe(2);
    });
  });

  describe('post items', () => {
    it('saves a post item and the blog route, and reads them back', async () => {
      const actor = await createUser('post-save', global('manager'));
      const post = await createPost();
      await saveMenu(db, actor, 'main', {
        version: 1,
        items: [
          node('Article', { type: 'post', postId: post.id }, null, 0),
          node('Blog', { type: 'route', route: 'blog' }, null, 1),
        ],
      });

      const menu = await getMenuForEditing(
        db,
        { userId: actor, assignments: [global('manager')] },
        'main',
      );
      expect(menu.items.map((item) => item.target)).toEqual([
        { type: 'post', postId: post.id },
        { type: 'route', route: 'blog' },
      ]);
      expect(menu.items[0]).toMatchObject({
        state: 'ok',
        post: { title: post.title, slug: post.slug, minRole: 'public' },
        page: null,
      });
      expect(menu.items[1]).toMatchObject({ state: null, post: null });
      expect(menu.posts.map((choice) => choice.id)).toContain(post.id);
    });

    it('clears the post column when the item changes its type', async () => {
      const actor = await createUser('post-clear', global('manager'));
      const post = await createPost();
      const item = node('Article', { type: 'post', postId: post.id });
      await saveMenu(db, actor, 'main', { version: 1, items: [item] });
      await saveMenu(db, actor, 'main', {
        version: 2,
        items: [{ ...item, target: { type: 'url', url: 'https://example.com' } }],
      });
      const [row] = await db.select().from(menuItems).where(eq(menuItems.id, item.id));
      expect(row).toMatchObject({ targetType: 'url', postId: null });
    });

    it('refuses a post that does not exist and leaves the stored menu as it was', async () => {
      const actor = await createUser('post-ghost', global('manager'));
      const kept = node('Gardé', { type: 'url', url: 'https://example.com' });
      await saveMenu(db, actor, 'main', { version: 1, items: [kept] });

      const attempt = saveMenu(db, actor, 'main', {
        version: 2,
        items: [kept, node('Fantôme', { type: 'post', postId: randomUUID() })],
      });

      expect(await errorCodeOf(attempt)).toBe('unknown_post');
      expect(await storedLabels('main')).toEqual(['Gardé']);
    });

    it('flags the state of every post item, and a deleted post as broken', async () => {
      const actor = await createUser('post-states', global('manager'));
      const open = await createPost();
      const draft = await createPost({ status: 'draft' });
      const over = await createPost({ end: new Date(Date.now() - 3_600_000) });
      const gone = await createPost();
      const items = [
        node('ok', { type: 'post', postId: open.id }, null, 0),
        node('draft', { type: 'post', postId: draft.id }, null, 1),
        node('expired', { type: 'post', postId: over.id }, null, 2),
        node('deleted', { type: 'post', postId: gone.id }, null, 3),
      ];
      await saveMenu(db, actor, 'main', { version: 1, items });
      await db.delete(posts).where(eq(posts.id, gone.id));

      const menu = await getMenuForEditing(
        db,
        { userId: actor, assignments: [global('manager')] },
        'main',
      );

      expect(menu.items.map((item) => [item.label, item.state])).toEqual([
        ['ok', 'ok'],
        ['draft', 'draft'],
        ['expired', 'expired'],
        ['deleted', 'deleted'],
      ]);
      expect(menu.items[3]!.target).toEqual({ type: 'post', postId: null });
      expect(menu.items[3]!.post).toBeNull();
      expect(menu.posts.map((choice) => choice.id)).not.toContain(gone.id);
      const choices = new Map(menu.posts.map((choice) => [choice.id, choice.state]));
      expect([choices.get(open.id), choices.get(draft.id), choices.get(over.id)]).toEqual([
        'ok',
        'draft',
        'expired',
      ]);
    });

    it('shows each viewer the posts they could read, with the blog link', async () => {
      const actor = await createUser('post-shown', global('manager'));
      const open = await createPost();
      const members = await createPost({ minRole: 'member' });
      const draft = await createPost({ status: 'draft' });
      const gone = await createPost();
      await saveMenu(db, actor, 'main', {
        version: 1,
        items: [
          node('Blog', { type: 'route', route: 'blog' }, null, 0),
          node('Ouvert', { type: 'post', postId: open.id }, null, 1),
          node('Membres', { type: 'post', postId: members.id }, null, 2),
          node('Brouillon', { type: 'post', postId: draft.id }, null, 3),
          node('Supprimé', { type: 'post', postId: gone.id }, null, 4),
        ],
      });
      await db.delete(posts).where(eq(posts.id, gone.id));

      const visitor = await getMenuForViewer(db, null, 'main');
      expect(visitor.map((item) => [item.label, item.href])).toEqual([
        ['Blog', '/blog'],
        ['Ouvert', `/blog/${open.slug}`],
      ]);
      const member = { userId: 'member', assignments: [global('member')] };
      expect((await getMenuForViewer(db, member, 'main')).map((item) => item.label)).toEqual([
        'Blog',
        'Ouvert',
        'Membres',
      ]);
    });
  });

  describe('getMenuForEditing', () => {
    it('is for global managers and admins only, and for the two menus only', async () => {
      const editor = await createUser('reader', global('editor'));
      const manager = await createUser('reader-m', global('manager'));
      const actor = (id: string) => getActor(db, id);

      expect(await errorCodeOf(getMenuForEditing(db, (await actor(editor))!, 'main'))).toBe(
        'forbidden',
      );
      expect(await errorCodeOf(getMenuForEditing(db, (await actor(manager))!, 'sidebar'))).toBe(
        'not_found',
      );
      expect(await getMenuForEditing(db, (await actor(manager))!, 'footer')).toMatchObject({
        key: 'footer',
        version: 1,
        items: [],
      });
    });

    it('shows the state of every page item, and the pages that can be chosen', async () => {
      const actor = await createUser('states', global('manager'));
      const open = await createPage();
      const draft = await createPage({ status: 'draft' });
      const withdrawn = await createPage({ status: 'withdrawn' });
      const later = await createPage({ start: new Date(Date.now() + 86_400_000) });
      const over = await createPage({ end: new Date(Date.now() - 86_400_000) });
      const gone = await createPage();
      const targets: [string, string][] = [
        ['ok', open.id],
        ['draft', draft.id],
        ['withdrawn', withdrawn.id],
        ['scheduled', later.id],
        ['expired', over.id],
        ['deleted', gone.id],
      ];
      const items = targets.map(([name, id], position) =>
        node(name, { type: 'page', pageId: id }, null, position),
      );
      items.push(node('url', { type: 'url', url: 'https://example.com' }, null, items.length));
      await saveMenu(db, actor, 'main', { version: 1, items });
      await db.delete(pages).where(eq(pages.id, gone.id));

      const menu = await getMenuForEditing(
        db,
        { userId: actor, assignments: [global('manager')] },
        'main',
      );

      expect(menu.items.map((item) => [item.label, item.state])).toEqual([
        ['ok', 'ok'],
        ['draft', 'draft'],
        ['withdrawn', 'withdrawn'],
        ['scheduled', 'scheduled'],
        ['expired', 'expired'],
        ['deleted', 'deleted'],
        ['url', null],
      ]);
      expect(menu.items[0]!.page).toEqual({
        title: open.title,
        path: open.path,
        minRole: 'public',
      });
      expect(menu.items[5]!.page).toBeNull();
      expect(menu.items[5]!.target).toEqual({ type: 'page', pageId: null });
      expect(menu.pages.map((page) => page.id)).toEqual(
        expect.arrayContaining([open.id, draft.id]),
      );
      expect(menu.pages.map((page) => page.id)).not.toContain(gone.id);
      const choices = new Map(menu.pages.map((page) => [page.id, page.state]));
      expect([choices.get(open.id), choices.get(draft.id), choices.get(over.id)]).toEqual([
        'ok',
        'draft',
        'expired',
      ]);
    });
  });

  describe('getMenuForViewer', () => {
    it('shows each viewer what they could follow, in order, with the links', async () => {
      const actor = await createUser('shown', global('manager'));
      const open = await createPage();
      const members = await createPage({ minRole: 'member' });
      const draft = await createPage({ status: 'draft' });
      const over = await createPage({ end: new Date(Date.now() - 86_400_000) });
      const gone = await createPage();

      const club = node('Le club', { type: 'none' }, null, 1);
      const onlyHidden = node('Cachés', { type: 'none' }, null, 5);
      const items = [
        node('Accueil', { type: 'page', pageId: open.id }, null, 0),
        club,
        node('Membres', { type: 'page', pageId: members.id }, club, 0),
        node('Public', { type: 'page', pageId: open.id }, club, 1),
        node('Externe', { type: 'url', url: 'https://example.com' }, null, 2),
        node('Brouillon', { type: 'page', pageId: draft.id }, null, 3),
        node('Expirée', { type: 'page', pageId: over.id }, null, 4),
        onlyHidden,
        node('Brouillon aussi', { type: 'page', pageId: draft.id }, onlyHidden, 0),
        node('Supprimée', { type: 'page', pageId: gone.id }, null, 6),
        node('Connexion', { type: 'route', route: 'login' }, null, 7),
        node('Mon compte', { type: 'route', route: 'account' }, null, 8),
      ];
      await saveMenu(db, actor, 'main', { version: 1, items });
      await db.delete(pages).where(eq(pages.id, gone.id));

      const names = (nodes: Awaited<ReturnType<typeof getMenuForViewer>>) =>
        nodes.map((item) => [item.label, item.children.map((child) => child.label)]);

      const visitor = await getMenuForViewer(db, null, 'main');
      expect(names(visitor)).toEqual([
        ['Accueil', []],
        ['Le club', ['Public']],
        ['Externe', []],
        ['Connexion', []],
      ]);
      expect(visitor[0]).toMatchObject({ href: `/${open.path}`, external: false });
      expect(visitor[2]).toMatchObject({ href: 'https://example.com', external: true });
      expect(visitor[3]).toMatchObject({ href: '/auth/connexion', external: false });

      const member = { userId: 'member', assignments: [global('member')] };
      expect(names(await getMenuForViewer(db, member, 'main'))).toEqual([
        ['Accueil', []],
        ['Le club', ['Membres', 'Public']],
        ['Externe', []],
        ['Mon compte', []],
      ]);
      // An editor does not see the draft in the menu: it is the site as visitors get it.
      const editor = { userId: 'editor', assignments: [global('editor')] };
      expect(names(await getMenuForViewer(db, editor, 'main')).map(([name]) => name)).not.toContain(
        'Brouillon',
      );
    });

    it('gives an empty menu when the menu has no item', async () => {
      expect(await getMenuForViewer(db, null, 'footer')).toEqual([]);
    });
  });
});
