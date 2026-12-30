import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { and, eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import { LayoutError } from '../layouts/errors';
import type { SaveLayoutInput } from '../layouts/types';
import { createMemoryStorage } from '../media/memory-storage.server';
import { variantKey } from '../media/process.server';
import { cleanUpAfterTests } from '../test-cleanup';
import { PageError } from './errors';
import { createPage, deletePage, repositionPage, updatePage } from './mutations.server';
import {
  findPageByPath,
  getPageForEditing,
  getPageForViewer,
  listPageTree,
  listParentOptions,
} from './queries.server';
import { RESERVED_SLUGS } from './rules';
import type { PageRecord, PageScopeMode, PublicationStatus } from './types';

const { layouts, layoutBlocks, pages, pageScopes, redirects, images, imageScopes, scopes, user } =
  schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('pages module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  const storage = createMemoryStorage();
  const pageIds: string[] = [];
  const layoutIds: string[] = [];

  // The home page is the page with an empty path, and there is one at most. The database may hold
  // the one of the demo (plan 016): these tests move it out of the way instead of deleting it, and
  // `afterAll` puts it back.
  const homeAside = `home-aside-${suffix}`;
  async function setAsideHome() {
    await db.update(pages).set({ slug: homeAside, path: homeAside }).where(eq(pages.path, ''));
  }
  async function putHomeBack() {
    await db.update(pages).set({ slug: '', path: '' }).where(eq(pages.path, homeAside));
  }

  afterAll(async () => {
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        // Deepest pages first: the parent link is `restrict`.
        const rows = await db.select().from(pages).where(inArray(pages.id, pageIds));
        const depth = (id: string): number => {
          const parent = rows.find((row) => row.id === id)?.parentId;
          return parent ? 1 + depth(parent) : 0;
        };
        for (const id of [...pageIds].sort((a, b) => depth(b) - depth(a))) {
          await db.delete(pages).where(inArray(pages.id, [id]));
        }
        await db.delete(layouts).where(inArray(layouts.id, layoutIds));
        await putHomeBack();
        await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
      });
    } finally {
      await close();
    }
  });

  const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
    role,
    scopeId,
  });
  const person = (name: string, ...assignments: Assignment[]): Actor => ({
    userId: label(name),
    assignments,
  });
  const admin = person('admin', on('admin'));
  const viewer = person('viewer');

  async function makeScope(name: string): Promise<string> {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: label(name) })
      .returning({ id: scopes.id });
    return created!.id;
  }

  async function makeImage(minRole: Role, name: string, ...imageScopeIds: string[]) {
    const [image] = await db
      .insert(images)
      .values({
        filename: `${name}-${suffix}.png`,
        altText: `Alt ${name}`,
        mimeType: 'image/png',
        sizeBytes: 1000,
        width: 800,
        height: 600,
        minRole,
      })
      .returning();
    if (imageScopeIds.length > 0) {
      await db
        .insert(imageScopes)
        .values(imageScopeIds.map((scopeId) => ({ imageId: image!.id, scopeId })));
    }
    return image!;
  }

  type PageSeed = {
    title?: string;
    slug: string;
    parent?: { id: string; path: string };
    position?: number;
    status?: PublicationStatus;
    start?: Date | null;
    end?: Date | null;
    scopeMode?: PageScopeMode;
    scopeIds?: string[];
    minRole?: Role | null;
    seoTitle?: string;
    seoDescription?: string;
    seoImageId?: string;
    createdBy?: string | null;
    blocks?: { minRole: Role; markdown: string }[];
  };

  /** A page, stored directly. Its path is the unique slug, prefixed by its parent's. */
  async function makePage(seed: PageSeed) {
    const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
    layoutIds.push(layout!.id);
    if (seed.blocks?.length) {
      await db.insert(layoutBlocks).values(
        seed.blocks.map((block, position) => ({
          layoutId: layout!.id,
          type: 'markdown',
          position,
          minRole: block.minRole,
          data: { markdown: block.markdown },
        })),
      );
    }
    const slug = seed.slug === '' ? '' : label(seed.slug);
    const path = seed.parent ? `${seed.parent.path}/${slug}` : slug;
    const [page] = await db
      .insert(pages)
      .values({
        layoutId: layout!.id,
        parentId: seed.parent?.id ?? null,
        slug,
        path,
        position: seed.position ?? 0,
        title: seed.title ?? seed.slug,
        publicationStatus: seed.status ?? 'published',
        publicationStartDate: seed.start ?? null,
        publicationEndDate: seed.end ?? null,
        scopeMode: seed.scopeMode ?? 'inherit',
        minRole: seed.minRole ?? null,
        seoTitle: seed.seoTitle,
        seoDescription: seed.seoDescription,
        seoImageId: seed.seoImageId,
        createdBy: seed.createdBy ?? null,
      })
      .returning();
    pageIds.push(page!.id);
    if (seed.scopeIds?.length) {
      await db
        .insert(pageScopes)
        .values(seed.scopeIds.map((scopeId) => ({ pageId: page!.id, scopeId })));
    }
    return page!;
  }

  const now = new Date('2026-06-15T12:00:00Z');

  describe('listPageTree and listParentOptions', () => {
    it('lists a 3-level tree in sibling order with depths and flags', async () => {
      const scopeA = await makeScope('tree-a');
      const club = await makePage({
        slug: 'club',
        position: 1,
        scopeMode: 'own',
        scopeIds: [scopeA],
      });
      const news = await makePage({ slug: 'news', position: 0 });
      const teams = await makePage({ slug: 'teams', parent: club, position: 1 });
      const history = await makePage({ slug: 'history', parent: club, position: 0 });
      const u13 = await makePage({ slug: 'u13', parent: teams });

      const items = await listPageTree(db, admin);
      const mine = items.filter((item) =>
        [club, news, teams, history, u13].some((page) => page.id === item.id),
      );

      expect(mine.map((item) => [item.id, item.depth])).toEqual([
        [news.id, 1],
        [club.id, 1],
        [history.id, 2],
        [teams.id, 2],
        [u13.id, 3],
      ]);
      expect(mine.map((item) => item.parentId)).toEqual([null, null, club.id, club.id, teams.id]);
      const byId = Object.fromEntries(mine.map((item) => [item.id, item]));
      expect(byId[club.id]).toMatchObject({
        hasChildren: true,
        canPublish: true,
        canDelete: true,
        effective: { scopeIds: [scopeA], minRole: 'public' },
      });
      expect(byId[u13.id]).toMatchObject({ hasChildren: false, effective: { scopeIds: [scopeA] } });
    });

    it('shows a scoped editor only the pages of their scope', async () => {
      const scopeA = await makeScope('scoped-a');
      const scopeB = await makeScope('scoped-b');
      const inA = await makePage({ slug: 'in-a', scopeMode: 'own', scopeIds: [scopeA] });
      const childOfA = await makePage({ slug: 'child-a', parent: inA });
      const inB = await makePage({ slug: 'in-b', scopeMode: 'own', scopeIds: [scopeB] });
      const global = await makePage({ slug: 'global' });

      const items = await listPageTree(db, person('editor-a', on('editor', scopeA)));
      const ids = items.map((item) => item.id);

      expect(ids).toEqual(expect.arrayContaining([inA.id, childOfA.id]));
      expect(ids).not.toContain(inB.id);
      expect(ids).not.toContain(global.id);
      const mine = items.find((item) => item.id === inA.id)!;
      expect(mine.canPublish).toBe(false);
      expect(mine.canDelete).toBe(false);
    });

    it('lists nothing for a viewer', async () => {
      await makePage({ slug: 'anything' });
      expect(await listPageTree(db, viewer)).toEqual([]);
    });

    it('offers parents that fit: not itself, not its descendants, within 3 levels', async () => {
      const root = await makePage({ slug: 'opt-root' });
      const child = await makePage({ slug: 'opt-child', parent: root });
      const grandchild = await makePage({ slug: 'opt-grandchild', parent: child });
      const other = await makePage({ slug: 'opt-other' });

      const forNew = (await listParentOptions(db, admin)).map((option) => option.id);
      expect(forNew).toEqual(expect.arrayContaining([root.id, child.id, other.id]));
      // A new page under a level 3 page would be level 4.
      expect(forNew).not.toContain(grandchild.id);

      // Moving `root` (a 3-level subtree) can only go to the root: nowhere deeper fits.
      const forRoot = (await listParentOptions(db, admin, root.id)).map((option) => option.id);
      expect(forRoot).not.toContain(root.id);
      expect(forRoot).not.toContain(child.id);
      expect(forRoot).not.toContain(other.id);

      // Moving a leaf can go under a level 1 or 2 page, but not under itself.
      const forLeaf = (await listParentOptions(db, admin, grandchild.id)).map((o) => o.id);
      expect(forLeaf).toEqual(expect.arrayContaining([root.id, child.id, other.id]));
      expect(forLeaf).not.toContain(grandchild.id);
    });

    it('offers a scoped editor only the parents in their scope', async () => {
      const scopeA = await makeScope('opt-a');
      const inA = await makePage({ slug: 'opt-in-a', scopeMode: 'own', scopeIds: [scopeA] });
      const global = await makePage({ slug: 'opt-global' });

      const options = (await listParentOptions(db, person('e', on('editor', scopeA)))).map(
        (option) => option.id,
      );
      expect(options).toContain(inA.id);
      expect(options).not.toContain(global.id);
    });
  });

  describe('getPageForEditing', () => {
    it('returns the page, its inherited values and the actor flags', async () => {
      const scopeA = await makeScope('edit-a');
      const parent = await makePage({
        slug: 'edit-parent',
        scopeMode: 'own',
        scopeIds: [scopeA],
        minRole: 'member',
      });
      const page = await makePage({ slug: 'edit-page', parent });

      const result = await getPageForEditing(db, admin, page.id);

      expect(result).toMatchObject({
        page: { id: page.id, version: 1 },
        effective: { scopeIds: [scopeA], minRole: 'member' },
        inherited: { scopeIds: [scopeA], minRole: 'member' },
        depth: 2,
        hasChildren: false,
        canPublish: true,
        canDelete: true,
        canBeRoot: true,
      });
      expect(result!.parentOptions.map((option) => option.id)).toContain(parent.id);
    });

    it('returns the scopes of a page sorted, and the whole parent set to a child that inherits', async () => {
      const scopeA = await makeScope('edit-multi-a');
      const scopeB = await makeScope('edit-multi-b');
      const sorted = [scopeA, scopeB].sort();
      const parent = await makePage({
        slug: 'edit-multi-parent',
        scopeMode: 'own',
        scopeIds: [scopeB, scopeA],
      });
      const child = await makePage({ slug: 'edit-multi-child', parent });

      const asParent = await getPageForEditing(db, admin, parent.id);
      expect(asParent!.page.scopeIds).toEqual(sorted);
      expect(asParent!.effective.scopeIds).toEqual(sorted);

      const asChild = await getPageForEditing(db, admin, child.id);
      expect(asChild!.page).toMatchObject({ scopeMode: 'inherit', scopeIds: [] });
      expect(asChild!.effective.scopeIds).toEqual(sorted);
      expect(asChild!.inherited.scopeIds).toEqual(sorted);
    });

    it('lets an editor of one of several scopes open the page, and refuses the others', async () => {
      const scopeA = await makeScope('edit-any-a');
      const scopeB = await makeScope('edit-any-b');
      const scopeC = await makeScope('edit-any-c');
      const page = await makePage({
        slug: 'edit-any',
        scopeMode: 'own',
        scopeIds: [scopeA, scopeB],
      });
      expect(
        await getPageForEditing(db, person('ea', on('editor', scopeA)), page.id),
      ).toMatchObject({ page: { id: page.id } });
      expect(
        await getPageForEditing(db, person('eb', on('editor', scopeB)), page.id),
      ).toMatchObject({ page: { id: page.id } });
      await expect(
        getPageForEditing(db, person('ec', on('editor', scopeC)), page.id),
      ).rejects.toMatchObject({ code: 'forbidden' });
    });

    it('lists a page with several scopes for an editor of one of them, and offers it as a parent', async () => {
      const scopeA = await makeScope('list-any-a');
      const scopeB = await makeScope('list-any-b');
      const scopeC = await makeScope('list-any-c');
      const page = await makePage({
        slug: 'list-any',
        scopeMode: 'own',
        scopeIds: [scopeB, scopeA],
      });
      const editorB = person('list-eb', on('editor', scopeB));
      expect((await listPageTree(db, editorB)).map((item) => item.id)).toContain(page.id);
      expect((await listParentOptions(db, editorB)).map((option) => option.id)).toContain(page.id);
      const editorC = person('list-ec', on('editor', scopeC));
      expect((await listPageTree(db, editorC)).map((item) => item.id)).not.toContain(page.id);
    });

    it('is null for an unknown or malformed id and refused for someone who cannot edit', async () => {
      const page = await makePage({ slug: 'edit-refused' });
      expect(await getPageForEditing(db, admin, randomUUID())).toBeNull();
      expect(await getPageForEditing(db, admin, 'not-an-id')).toBeNull();
      await expect(getPageForEditing(db, viewer, page.id)).rejects.toMatchObject({
        code: 'forbidden',
        reason: 'insufficient_role',
      });
    });
  });

  describe('findPageByPath', () => {
    it('finds a root page, a nested page, the home page, an old path and nothing', async () => {
      const root = await makePage({ slug: 'find-root' });
      const child = await makePage({ slug: 'find-child', parent: root });
      await db.insert(redirects).values({ fromPath: label('find-old'), pageId: child.id });

      const rootResult = await findPageByPath(db, root.path);
      expect(rootResult).toMatchObject({ kind: 'page' });
      const nested = await findPageByPath(db, child.path);
      expect(nested).toMatchObject({ kind: 'page' });
      expect(nested?.kind === 'page' && nested.chain.map((page) => page.id)).toEqual([
        child.id,
        root.id,
      ]);
      expect(await findPageByPath(db, label('find-old'))).toEqual({
        kind: 'redirect',
        to: child.path,
      });
      expect(await findPageByPath(db, label('find-nothing'))).toBeNull();
    });
  });

  describe('getPageForViewer', () => {
    const view = (who: Actor | null, path: string) => getPageForViewer(db, storage, who, path, now);

    it('shows a published public page, with its title and blocks', async () => {
      const page = await makePage({
        slug: 'view-public',
        title: 'À propos',
        blocks: [{ minRole: 'public', markdown: 'Bonjour' }],
      });
      const result = await view(null, `/${page.path}/`);
      expect(result).toMatchObject({
        kind: 'page',
        page: { id: page.id, title: 'À propos' },
        unpublished: false,
        restricted: false,
        canEdit: false,
        seo: { title: 'À propos', description: null, imageUrl: null },
      });
      expect(result.kind === 'page' && result.blocks.map((block) => block.data)).toEqual([
        { markdown: 'Bonjour' },
      ]);
    });

    it('answers a path with capitals and a trailing slash', async () => {
      const page = await makePage({ slug: 'view-spelling' });
      expect((await view(null, `//${page.path.toUpperCase()}//`)).kind).toBe('page');
    });

    it('hides a draft, a withdrawn, an expired and a not-yet-started page from a visitor', async () => {
      const draft = await makePage({ slug: 'view-draft', status: 'draft' });
      const withdrawn = await makePage({ slug: 'view-withdrawn', status: 'withdrawn' });
      const expired = await makePage({
        slug: 'view-expired',
        end: new Date('2026-06-01T00:00:00Z'),
      });
      const early = await makePage({
        slug: 'view-early',
        start: new Date('2026-07-01T00:00:00Z'),
      });
      for (const page of [draft, withdrawn, expired, early]) {
        expect(await view(null, page.path)).toEqual({ kind: 'not_found' });
        expect(await view(viewer, page.path)).toEqual({ kind: 'not_found' });
      }
    });

    it('shows an unpublished page to someone who can edit it, and to nobody else', async () => {
      const scopeA = await makeScope('view-a');
      const scopeB = await makeScope('view-b');
      const draft = await makePage({
        slug: 'view-draft-a',
        status: 'draft',
        scopeMode: 'own',
        scopeIds: [scopeA],
      });

      const editor = await view(person('e-a', on('editor', scopeA)), draft.path);
      expect(editor).toMatchObject({
        kind: 'page',
        unpublished: true,
        canEdit: true,
        restricted: true,
      });
      expect(await view(person('e-b', on('editor', scopeB)), draft.path)).toEqual({
        kind: 'not_found',
      });
      expect(await view(admin, draft.path)).toMatchObject({ kind: 'page', unpublished: true });
    });

    it('asks a visitor to sign in and refuses a viewer whose rank is too low', async () => {
      const page = await makePage({ slug: 'view-member', minRole: 'member' });
      expect(await view(null, page.path)).toEqual({ kind: 'login_required' });
      expect(await view(viewer, page.path)).toEqual({ kind: 'forbidden' });
      expect(await view(person('m', on('member')), page.path)).toMatchObject({
        kind: 'page',
        restricted: true,
      });
    });

    it('inherits the role: a restricted parent restricts its child, and a child can open up', async () => {
      const restricted = await makePage({ slug: 'view-parent', minRole: 'viewer' });
      const inheriting = await makePage({ slug: 'view-inherit', parent: restricted });
      const opened = await makePage({ slug: 'view-open', parent: restricted, minRole: 'public' });
      const publicParent = await makePage({ slug: 'view-pub-parent' });
      const restrictedChild = await makePage({
        slug: 'view-restricted-child',
        parent: publicParent,
        minRole: 'viewer',
      });

      expect(await view(null, inheriting.path)).toEqual({ kind: 'login_required' });
      expect((await view(viewer, inheriting.path)).kind).toBe('page');
      expect((await view(null, opened.path)).kind).toBe('page');
      expect(await view(null, restrictedChild.path)).toEqual({ kind: 'login_required' });
    });

    it('uses the scope of the page to decide the role of an editor', async () => {
      const scopeA = await makeScope('role-a');
      const scopeB = await makeScope('role-b');
      const page = await makePage({
        slug: 'view-scoped',
        scopeMode: 'own',
        scopeIds: [scopeA],
        minRole: 'editor',
      });
      expect((await view(person('ea', on('editor', scopeA)), page.path)).kind).toBe('page');
      expect(await view(person('eb', on('editor', scopeB)), page.path)).toEqual({
        kind: 'forbidden',
      });
    });

    it('lets someone who holds the role on any one of the scopes view the page', async () => {
      const scopeA = await makeScope('view-any-a');
      const scopeB = await makeScope('view-any-b');
      const scopeC = await makeScope('view-any-c');
      const page = await makePage({
        slug: 'view-any',
        scopeMode: 'own',
        scopeIds: [scopeA, scopeB],
        minRole: 'editor',
      });
      expect((await view(person('va', on('editor', scopeA)), page.path)).kind).toBe('page');
      expect((await view(person('vb', on('editor', scopeB)), page.path)).kind).toBe('page');
      expect(await view(person('vc', on('editor', scopeC)), page.path)).toEqual({
        kind: 'forbidden',
      });
    });

    it('gives a child that inherits the whole set of scopes of its parent', async () => {
      const scopeA = await makeScope('view-inh-a');
      const scopeB = await makeScope('view-inh-b');
      const parent = await makePage({
        slug: 'view-inh-parent',
        scopeMode: 'own',
        scopeIds: [scopeA, scopeB],
      });
      const child = await makePage({ slug: 'view-inh-child', parent, minRole: 'editor' });
      expect((await view(person('ia', on('editor', scopeA)), child.path)).kind).toBe('page');
      expect((await view(person('ib', on('editor', scopeB)), child.path)).kind).toBe('page');
    });

    it('replaces the scopes of the parent with the own list of the child', async () => {
      const scopeA = await makeScope('view-rep-a');
      const scopeB = await makeScope('view-rep-b');
      const parent = await makePage({
        slug: 'view-rep-parent',
        scopeMode: 'own',
        scopeIds: [scopeA, scopeB],
      });
      const child = await makePage({
        slug: 'view-rep-child',
        parent,
        scopeMode: 'own',
        scopeIds: [scopeB],
        minRole: 'editor',
      });
      expect((await view(person('ra', on('editor', scopeA)), child.path)).kind).toBe('forbidden');
      expect((await view(person('rb', on('editor', scopeB)), child.path)).kind).toBe('page');
    });

    it('never sends a block above the viewer role', async () => {
      const page = await makePage({
        slug: 'view-blocks',
        blocks: [
          { minRole: 'public', markdown: 'Pour tous' },
          { minRole: 'viewer', markdown: 'Pour les connectés' },
          { minRole: 'admin', markdown: 'Secret' },
        ],
      });
      const asVisitor = await view(null, page.path);
      const asViewer = await view(viewer, page.path);
      const asAdmin = await view(admin, page.path);
      const texts = (result: Awaited<ReturnType<typeof view>>) =>
        result.kind === 'page' ? JSON.stringify(result.blocks) : '';

      expect(texts(asVisitor)).toContain('Pour tous');
      expect(texts(asVisitor)).not.toContain('connectés');
      expect(texts(asVisitor)).not.toContain('Secret');
      expect(texts(asViewer)).toContain('connectés');
      expect(texts(asViewer)).not.toContain('Secret');
      expect(texts(asAdmin)).toContain('Secret');
    });

    it('builds the SEO tags from the page and a public image', async () => {
      const image = await makeImage('public', 'seo');
      const page = await makePage({
        slug: 'view-seo',
        title: 'Titre',
        seoTitle: '  Titre SEO  ',
        seoDescription: 'Une description',
        seoImageId: image.id,
      });
      const result = await view(null, page.path);
      expect(result.kind === 'page' && result.seo).toEqual({
        title: 'Titre SEO',
        description: 'Une description',
        imageUrl: storage.publicUrl(variantKey(image.id, '1600', 'image/png')),
      });
    });

    it('leaves out a SEO image that is no longer public', async () => {
      const image = await makeImage('viewer', 'seo-restricted');
      const page = await makePage({ slug: 'view-seo-private', seoImageId: image.id });
      const result = await view(null, page.path);
      expect(result.kind === 'page' && result.seo.imageUrl).toBeNull();
    });

    it('follows an old path only to a page that is readable or asks to sign in', async () => {
      const page = await makePage({ slug: 'view-moved' });
      const secret = await makePage({ slug: 'view-moved-draft', status: 'draft' });
      const restricted = await makePage({ slug: 'view-moved-member', minRole: 'member' });
      await db.insert(redirects).values([
        { fromPath: label('old-moved'), pageId: page.id },
        { fromPath: label('old-draft'), pageId: secret.id },
        { fromPath: label('old-member'), pageId: restricted.id },
      ]);

      expect(await view(null, label('old-moved'))).toEqual({
        kind: 'redirect',
        to: `/${page.path}`,
      });
      // Nothing shows that a draft once lived at the old path.
      expect(await view(null, label('old-draft'))).toEqual({ kind: 'not_found' });
      expect(await view(null, label('old-member'))).toEqual({
        kind: 'redirect',
        to: `/${restricted.path}`,
      });
    });

    it('answers not found for an unknown path', async () => {
      expect(await view(null, label('nothing-here'))).toEqual({ kind: 'not_found' });
    });
  });

  // --- Mutations ----------------------------------------------------------------------------

  describe('mutations', () => {
    /** A real account, since pages and layouts record who created them. */
    async function makeActor(name: string, ...assignments: Assignment[]): Promise<Actor> {
      const id = label(name);
      await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
      return { userId: id, assignments };
    }

    const base = (slug: string, overrides: Record<string, unknown> = {}) => ({
      title: `Page ${slug}`,
      slug: slug === '' ? '' : label(slug),
      parentId: null,
      publicationStatus: 'draft',
      publicationStartDate: null,
      publicationEndDate: null,
      scope: { mode: 'inherit', scopeIds: [] },
      minRole: null,
      seoTitle: null,
      seoDescription: null,
      seoImageId: null,
      ...overrides,
    });

    /** Creates a page and remembers it for the cleanup. */
    async function create(
      actor: Actor,
      slug: string,
      overrides: Record<string, unknown> = {},
      layout?: SaveLayoutInput,
    ) {
      const saved = await createPage(db, actor, base(slug, overrides), layout);
      pageIds.push(saved.page.id);
      layoutIds.push(saved.page.layoutId);
      return saved;
    }

    const update = (
      actor: Actor,
      page: PageRecord,
      overrides: Record<string, unknown> = {},
      layout?: SaveLayoutInput,
    ) =>
      updatePage(
        db,
        actor,
        page.id,
        {
          ...base('unused'),
          title: page.title,
          slug: page.slug,
          parentId: page.parentId,
          publicationStatus: page.publicationStatus,
          publicationStartDate: page.publicationStartDate,
          publicationEndDate: page.publicationEndDate,
          scope: { mode: page.scopeMode, scopeIds: page.scopeIds },
          minRole: page.minRole,
          seoTitle: page.seoTitle,
          seoDescription: page.seoDescription,
          seoImageId: page.seoImageId,
          expectedVersion: page.version,
          ...overrides,
        },
        layout,
      );

    const block = (markdown: string) => ({
      id: randomUUID(),
      type: 'markdown',
      minRole: 'public' as const,
      data: { markdown },
    });

    const codeOf = async (operation: Promise<unknown>) => {
      try {
        await operation;
      } catch (error) {
        if (error instanceof PageError) return error.code;
        if (error instanceof LayoutError) return `layout:${error.code}`;
        throw error;
      }
      throw new Error('The operation was accepted, but it should have been refused');
    };

    const pageRow = async (id: string) =>
      (await db.select().from(pages).where(eq(pages.id, id)))[0];
    /** The own scopes of a page as stored, sorted. */
    const scopesOf = async (id: string) =>
      (await db.select().from(pageScopes).where(eq(pageScopes.pageId, id)))
        .map((row) => row.scopeId)
        .sort();
    /** A page as the module sees it, with its own scopes. */
    const pageRecord = async (id: string): Promise<PageRecord> => {
      const row = (await pageRow(id))!;
      return {
        ...row,
        scopeMode: row.scopeMode as PageScopeMode,
        publicationStatus: row.publicationStatus as PublicationStatus,
        scopeIds: await scopesOf(id),
      };
    };
    const redirectsOf = async (pageId: string) =>
      (await db.select().from(redirects).where(eq(redirects.pageId, pageId))).map(
        (row) => row.fromPath,
      );

    it('creates a root page, a child and a grandchild with their paths and positions', async () => {
      const admin = await makeActor('m-admin', on('admin'));
      const root = await create(admin, 'c-root');
      const sibling = await create(admin, 'c-sibling');
      const child = await create(admin, 'c-child', { parentId: root.page.id });
      const second = await create(admin, 'c-second', { parentId: root.page.id });
      const grandchild = await create(admin, 'c-grand', { parentId: child.page.id });

      expect(root.page).toMatchObject({
        path: label('c-root'),
        version: 1,
        createdBy: admin.userId,
      });
      expect(sibling.page.position).toBe(root.page.position + 1);
      expect(child.page).toMatchObject({
        path: `${label('c-root')}/${label('c-child')}`,
        position: 0,
      });
      expect(second.page.position).toBe(1);
      expect(grandchild.page.path).toBe(
        `${label('c-root')}/${label('c-child')}/${label('c-grand')}`,
      );
      // The layout is created with the page.
      expect(root.layout).toMatchObject({ version: 1, blocks: [] });
    });

    it('refuses a fourth level, a duplicate sibling slug and every reserved slug', async () => {
      const admin = await makeActor('v-admin', on('admin'));
      const a = await create(admin, 'v-a');
      const b = await create(admin, 'v-b', { parentId: a.page.id });
      const c = await create(admin, 'v-c', { parentId: b.page.id });

      expect(await codeOf(createPage(db, admin, base('v-d', { parentId: c.page.id })))).toBe(
        'max_depth',
      );
      expect(await codeOf(createPage(db, admin, base('v-a')))).toBe('slug_taken');
      expect(await codeOf(createPage(db, admin, base('v-b', { parentId: a.page.id })))).toBe(
        'slug_taken',
      );
      for (const slug of RESERVED_SLUGS.filter((reserved) => !reserved.includes('.'))) {
        expect(await codeOf(createPage(db, admin, { ...base('x'), slug }))).toBe('reserved_slug');
      }
      expect(await codeOf(createPage(db, admin, { ...base('x'), slug: 'Bad Slug' }))).toBe(
        'invalid_slug',
      );
      expect(await codeOf(createPage(db, admin, { ...base('x'), title: '  ' }))).toBe(
        'invalid_input',
      );
      // A reserved slug is fine below the root.
      await create(admin, 'v-ok', { parentId: a.page.id, slug: 'blog' });
    });

    it('creates the home page once, with no parent, for a global manager only', async () => {
      const admin = await makeActor('h-admin', on('admin'));
      const manager = await makeActor('h-manager', on('manager'));
      const scoped = await makeActor('h-scoped', on('manager', await makeScope('h-scope')));
      const editor = await makeActor('h-editor', on('editor'));
      await setAsideHome();

      expect(await codeOf(createPage(db, editor, base('')))).toBe('forbidden');
      expect(await codeOf(createPage(db, scoped, base('')))).toBe('forbidden');
      const home = await create(manager, '');
      expect(home.page).toMatchObject({ path: '', slug: '' });
      expect(await codeOf(createPage(db, admin, base('')))).toBe('slug_taken');

      // It has no children and does not move or get a slug.
      expect(await codeOf(createPage(db, admin, base('h-child', { parentId: home.page.id })))).toBe(
        'home_page',
      );
      expect(await codeOf(update(admin, home.page, { slug: label('h-renamed') }))).toBe(
        'home_page',
      );
      const other = await create(admin, 'h-other');
      expect(
        await codeOf(createPage(db, admin, { ...base('x'), slug: '', parentId: other.page.id })),
      ).toBe('invalid_slug');
      await deleteHome();
    });

    async function deleteHome() {
      await db.delete(pages).where(eq(pages.path, ''));
    }

    it('checks who may create where, and who may set status, scope and role', async () => {
      const scopeA = await makeScope('r-a');
      const scopeB = await makeScope('r-b');
      const admin = await makeActor('r-admin', on('admin'));
      const globalEditor = await makeActor('r-ge', on('editor'));
      const editorA = await makeActor('r-ea', on('editor', scopeA));
      const managerA = await makeActor('r-ma', on('manager', scopeA));
      const viewerOnly = await makeActor('r-viewer');
      const inA = await create(admin, 'r-in-a', { scope: { mode: 'own', scopeIds: [scopeA] } });

      // A scoped editor creates under a parent in their scope, not at the root, not elsewhere.
      await create(editorA, 'r-child', { parentId: inA.page.id });
      expect(await codeOf(createPage(db, editorA, base('r-root')))).toBe('forbidden');
      const inB = await create(admin, 'r-in-b', { scope: { mode: 'own', scopeIds: [scopeB] } });
      expect(await codeOf(createPage(db, editorA, base('r-b', { parentId: inB.page.id })))).toBe(
        'forbidden',
      );
      expect(await codeOf(createPage(db, viewerOnly, base('r-v')))).toBe('forbidden');

      // An editor makes drafts only, and cannot choose a scope or a role above their own.
      expect(
        await codeOf(
          createPage(db, globalEditor, base('r-pub', { publicationStatus: 'published' })),
        ),
      ).toBe('forbidden');
      expect(
        await codeOf(
          createPage(
            db,
            globalEditor,
            base('r-scope', { scope: { mode: 'own', scopeIds: [scopeA] } }),
          ),
        ),
      ).toBe('forbidden');
      expect(
        await codeOf(createPage(db, globalEditor, base('r-role', { minRole: 'manager' }))),
      ).toBe('forbidden');
      await create(globalEditor, 'r-role-ok', { minRole: 'editor' });

      // A scoped manager publishes in their scope, and picks only a scope they hold.
      await create(managerA, 'r-pub-ok', { parentId: inA.page.id, publicationStatus: 'published' });
      expect(
        await codeOf(
          createPage(
            db,
            managerA,
            base('r-wrong-scope', {
              parentId: inA.page.id,
              scope: { mode: 'own', scopeIds: [scopeB] },
            }),
          ),
        ),
      ).toBe('forbidden');
      expect(
        await codeOf(createPage(db, admin, base('r-no-parent', { parentId: randomUUID() }))),
      ).toBe('invalid_parent');
    });

    it('refuses dates out of order, an unknown scope and a SEO image that is not public', async () => {
      const admin = await makeActor('d-admin', on('admin'));
      const start = new Date('2026-06-01T00:00:00Z');
      expect(
        await codeOf(
          createPage(
            db,
            admin,
            base('d-dates', { publicationStartDate: start, publicationEndDate: start }),
          ),
        ),
      ).toBe('invalid_publication_dates');
      expect(
        await codeOf(
          createPage(
            db,
            admin,
            base('d-scope', { scope: { mode: 'own', scopeIds: [randomUUID()] } }),
          ),
        ),
      ).toBe('invalid_input');

      const restricted = await makeImage('viewer', 'seo-restricted-m');
      const publicImage = await makeImage('public', 'seo-public-m');
      expect(
        await codeOf(createPage(db, admin, base('d-restricted', { seoImageId: restricted.id }))),
      ).toBe('seo_image_not_public');
      expect(
        await codeOf(createPage(db, admin, base('d-unknown', { seoImageId: randomUUID() }))),
      ).toBe('seo_image_not_public');
      const ok = await create(admin, 'd-ok', { seoImageId: publicImage.id });
      expect(ok.page.seoImageId).toBe(publicImage.id);

      // A page that is saved later with a restricted image is refused too.
      expect(await codeOf(update(admin, ok.page, { seoImageId: restricted.id }))).toBe(
        'seo_image_not_public',
      );
    });

    it('refuses a SEO image that shares no scope with the page, and accepts one that does or that has none', async () => {
      const admin = await makeActor('img-admin', on('admin'));
      const scopeA = await makeScope('seo-a');
      const scopeB = await makeScope('seo-b');
      const inA = await makeImage('public', 'seo-in-a', scopeA);
      const inB = await makeImage('public', 'seo-in-b', scopeB);
      const unscoped = await makeImage('public', 'seo-unscoped');
      const own = (...scopeIds: string[]) => ({ mode: 'own', scopeIds });

      // Creating.
      expect(
        await codeOf(
          createPage(db, admin, base('o-other', { scope: own(scopeA), seoImageId: inB.id })),
        ),
      ).toBe('seo_image_out_of_scope');
      expect(await codeOf(createPage(db, admin, base('o-none', { seoImageId: inA.id })))).toBe(
        'seo_image_out_of_scope',
      );
      const same = await create(admin, 'o-same', { scope: own(scopeA), seoImageId: inA.id });
      expect(same.page.seoImageId).toBe(inA.id);
      await create(admin, 'o-free', { scope: own(scopeA), seoImageId: unscoped.id });
      await create(admin, 'o-global', { seoImageId: unscoped.id });
      const multi = await create(admin, 'o-multi', {
        scope: own(scopeA, scopeB),
        seoImageId: inB.id,
      });

      // Updating the image.
      expect(await codeOf(update(admin, same.page, { seoImageId: inB.id }))).toBe(
        'seo_image_out_of_scope',
      );
      expect((await update(admin, same.page, { seoImageId: unscoped.id })).page.seoImageId).toBe(
        unscoped.id,
      );

      // Changing the own scopes so the existing image no longer fits.
      expect(await codeOf(update(admin, multi.page, { scope: own(scopeA) }))).toBe(
        'seo_image_out_of_scope',
      );
      expect(await scopesOf(multi.page.id)).toEqual([scopeA, scopeB].sort());
      await update(admin, multi.page, { scope: own(scopeA, scopeB), title: 'Still fits' });
    });

    it('rolls the page back when the layout is refused', async () => {
      const admin = await makeActor('l-admin', on('admin'));
      const before = (await db.select().from(layouts).where(eq(layouts.createdBy, admin.userId)))
        .length;

      const tooLong = block('x'.repeat(20_001));
      expect(
        await codeOf(
          createPage(db, admin, base('l-rolled-back'), { expectedVersion: 1, blocks: [tooLong] }),
        ),
      ).toBe('layout:invalid_block_data');

      expect(
        await db
          .select()
          .from(pages)
          .where(eq(pages.slug, label('l-rolled-back'))),
      ).toEqual([]);
      expect(
        (await db.select().from(layouts).where(eq(layouts.createdBy, admin.userId))).length,
      ).toBe(before);
    });

    it('creates a page with its blocks in one go', async () => {
      const admin = await makeActor('b-admin', on('admin'));
      const first = block('Un');
      const saved = await create(admin, 'b-blocks', {}, { expectedVersion: 99, blocks: [first] });
      expect(saved.layout.version).toBe(2);
      expect(saved.layout.blocks).toMatchObject([{ id: first.id, data: { markdown: 'Un' } }]);
    });

    it('updates a page and its layout together and bumps both versions', async () => {
      const admin = await makeActor('u-admin', on('admin'));
      const created = await create(admin, 'u-page');
      const blockA = block('Salut');

      const saved = await update(
        admin,
        created.page,
        { title: 'Nouveau titre', seoTitle: 'SEO' },
        { expectedVersion: created.layout.version, blocks: [blockA] },
      );

      expect(saved.page).toMatchObject({ title: 'Nouveau titre', seoTitle: 'SEO', version: 2 });
      expect(saved.layout).toMatchObject({ version: 2 });
      expect(saved.layout.blocks).toHaveLength(1);
    });

    it('refuses a stale page version and a stale layout version, changing nothing', async () => {
      const admin = await makeActor('s-admin', on('admin'));
      const created = await create(admin, 's-page');
      await update(admin, created.page, { title: 'Premier' });

      // The first save moved the version: the form that loaded version 1 is stale.
      expect(await codeOf(update(admin, created.page, { title: 'Second' }))).toBe('conflict');
      expect((await pageRow(created.page.id))!.title).toBe('Premier');

      // A stale layout rolls back the page fields of the same save.
      const fresh = await pageRecord(created.page.id);
      const staleLayout = { expectedVersion: 5, blocks: [block('Perdu')] };
      expect(await codeOf(update(admin, fresh, { title: 'Annulé' }, staleLayout))).toBe(
        'layout:conflict',
      );
      const after = (await pageRow(created.page.id))!;
      expect(after.title).toBe('Premier');
      expect(after.version).toBe(fresh.version);
    });

    it('gives one success and one conflict to two saves of the same version', async () => {
      const admin = await makeActor('k-admin', on('admin'));
      const created = await create(admin, 'k-page');

      const results = await Promise.allSettled([
        update(admin, created.page, { title: 'A' }),
        update(admin, created.page, { title: 'B' }),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const failure = results.find(
        (result) => result.status === 'rejected',
      ) as PromiseRejectedResult;
      expect((failure.reason as PageError).code).toBe('conflict');
      expect((await pageRow(created.page.id))!.version).toBe(2);
    });

    describe('several scopes', () => {
      it('stores the own scopes of a page, returns them and replaces them on save', async () => {
        const scopeA = await makeScope('ms-a');
        const scopeB = await makeScope('ms-b');
        const scopeC = await makeScope('ms-c');
        const admin = await makeActor('ms-admin', on('admin'));
        const created = await create(admin, 'ms-page', {
          scope: { mode: 'own', scopeIds: [scopeB, scopeA] },
        });
        expect(created.page.scopeIds).toEqual([scopeB, scopeA]);
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeB].sort());

        const saved = await update(admin, await pageRecord(created.page.id), {
          scope: { mode: 'own', scopeIds: [scopeC, scopeA] },
        });
        expect(saved.page.scopeIds).toEqual([scopeC, scopeA]);
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeC].sort());

        // Back to inherit: no row is left, and the mode says so.
        await update(admin, await pageRecord(created.page.id), {
          scope: { mode: 'inherit', scopeIds: [] },
        });
        expect(await scopesOf(created.page.id)).toEqual([]);
        expect((await pageRow(created.page.id))!.scopeMode).toBe('inherit');
      });

      it('keeps no scope for an own list that is empty', async () => {
        const scopeA = await makeScope('ms-empty-a');
        const admin = await makeActor('ms-empty-admin', on('admin'));
        const parent = await create(admin, 'ms-empty-parent', {
          scope: { mode: 'own', scopeIds: [scopeA] },
        });
        const child = await create(admin, 'ms-empty-child', {
          parentId: parent.page.id,
          scope: { mode: 'own', scopeIds: [] },
        });
        expect(await scopesOf(child.page.id)).toEqual([]);
        const editing = await getPageForEditing(db, admin, child.page.id);
        expect(editing!.effective.scopeIds).toEqual([]);
        expect(editing!.inherited.scopeIds).toEqual([scopeA]);
      });

      it('leaves the scopes alone when a save does not change them', async () => {
        const scopeA = await makeScope('ms-same-a');
        const scopeB = await makeScope('ms-same-b');
        const admin = await makeActor('ms-same-admin', on('admin'));
        const created = await create(admin, 'ms-same', {
          scope: { mode: 'own', scopeIds: [scopeA, scopeB] },
        });
        await update(admin, await pageRecord(created.page.id), {
          title: 'Autre titre',
          scope: { mode: 'own', scopeIds: [scopeB, scopeA] },
        });
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeB].sort());
      });

      it('refuses an unknown scope in the list and deletes the page links with the page', async () => {
        const scopeA = await makeScope('ms-bad-a');
        const admin = await makeActor('ms-bad-admin', on('admin'));
        expect(
          await codeOf(
            createPage(
              db,
              admin,
              base('ms-bad', { scope: { mode: 'own', scopeIds: [scopeA, randomUUID()] } }),
            ),
          ),
        ).toBe('invalid_input');

        const created = await create(admin, 'ms-del', {
          scope: { mode: 'own', scopeIds: [scopeA] },
        });
        await deletePage(db, admin, created.page.id);
        expect(await scopesOf(created.page.id)).toEqual([]);
      });

      it('lets a scoped manager keep the scopes they do not hold while they change their own', async () => {
        const scopeA = await makeScope('ms-m-a');
        const scopeB = await makeScope('ms-m-b');
        const admin = await makeActor('ms-m-admin', on('admin'));
        const managerAB = await makeActor('ms-m-ab', on('manager', scopeA), on('manager', scopeB));
        const managerA = await makeActor('ms-m-ma', on('manager', scopeA));
        const created = await create(admin, 'ms-m-page', {
          scope: { mode: 'own', scopeIds: [scopeA, scopeB] },
        });

        // Saving the page as it is, with B kept, is allowed: B is not theirs to change.
        await update(managerA, await pageRecord(created.page.id), { title: 'Titre' });
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeB].sort());

        // Removing or adding a scope they do not hold is refused.
        expect(
          await codeOf(
            update(managerA, await pageRecord(created.page.id), {
              scope: { mode: 'own', scopeIds: [scopeA] },
            }),
          ),
        ).toBe('forbidden');
        const other = await makeScope('ms-m-other');
        expect(
          await codeOf(
            update(managerA, await pageRecord(created.page.id), {
              scope: { mode: 'own', scopeIds: [scopeA, scopeB, other] },
            }),
          ),
        ).toBe('forbidden');
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeB].sort());

        // A manager of both may drop one of them, but not all of them.
        await update(managerAB, await pageRecord(created.page.id), {
          scope: { mode: 'own', scopeIds: [scopeA] },
        });
        expect(await scopesOf(created.page.id)).toEqual([scopeA]);
        expect(
          await codeOf(
            update(managerAB, await pageRecord(created.page.id), {
              scope: { mode: 'own', scopeIds: [] },
            }),
          ),
        ).toBe('forbidden');
        expect(
          await codeOf(
            update(managerAB, await pageRecord(created.page.id), {
              scope: { mode: 'inherit', scopeIds: [] },
            }),
          ),
        ).toBe('forbidden');
        expect(await scopesOf(created.page.id)).toEqual([scopeA]);
      });

      it('lets a global manager empty the list or inherit', async () => {
        const scopeA = await makeScope('ms-g-a');
        const admin = await makeActor('ms-g-admin', on('admin'));
        const globalManager = await makeActor('ms-g-gm', on('manager'));
        const created = await create(admin, 'ms-g-page', {
          scope: { mode: 'own', scopeIds: [scopeA] },
        });
        await update(globalManager, await pageRecord(created.page.id), {
          scope: { mode: 'own', scopeIds: [] },
        });
        expect(await scopesOf(created.page.id)).toEqual([]);
      });

      it('lets an editor of one of the scopes edit the text of a page with several scopes', async () => {
        const scopeA = await makeScope('ms-e-a');
        const scopeB = await makeScope('ms-e-b');
        const admin = await makeActor('ms-e-admin', on('admin'));
        const editorB = await makeActor('ms-e-eb', on('editor', scopeB));
        const created = await create(admin, 'ms-e-page', {
          scope: { mode: 'own', scopeIds: [scopeA, scopeB] },
        });
        await update(editorB, await pageRecord(created.page.id), { title: 'Édité' });
        expect((await pageRow(created.page.id))!.title).toBe('Édité');
        expect(await scopesOf(created.page.id)).toEqual([scopeA, scopeB].sort());
      });

      it('lets a scoped editor create under a parent that has several scopes, one of them theirs', async () => {
        const scopeA = await makeScope('ms-c-a');
        const scopeB = await makeScope('ms-c-b');
        const admin = await makeActor('ms-c-admin', on('admin'));
        const editorB = await makeActor('ms-c-eb', on('editor', scopeB));
        const parent = await create(admin, 'ms-c-parent', {
          scope: { mode: 'own', scopeIds: [scopeA, scopeB] },
        });
        const child = await create(editorB, 'ms-c-child', { parentId: parent.page.id });
        expect(child.page.scopeIds).toEqual([]);
        const editing = await getPageForEditing(db, admin, child.page.id);
        expect(editing!.effective.scopeIds).toEqual([scopeA, scopeB].sort());
      });
    });

    it('checks each changed field against its rule', async () => {
      const scopeA = await makeScope('f-a');
      const scopeB = await makeScope('f-b');
      const admin = await makeActor('f-admin', on('admin'));
      const editorA = await makeActor('f-ea', on('editor', scopeA));
      const managerA = await makeActor('f-ma', on('manager', scopeA));
      const root = await create(admin, 'f-root', { scope: { mode: 'own', scopeIds: [scopeA] } });
      const draft = await create(editorA, 'f-draft', { parentId: root.page.id });
      const page = draft.page;

      // An editor edits the text, but not the status, the scope or a role above their own.
      await update(editorA, page, { title: 'Titre' });
      const fresh = async () => await pageRecord(page.id);
      expect(await codeOf(update(editorA, await fresh(), { publicationStatus: 'published' }))).toBe(
        'forbidden',
      );
      expect(
        await codeOf(update(editorA, await fresh(), { scope: { mode: 'own', scopeIds: [] } })),
      ).toBe('forbidden');
      expect(await codeOf(update(editorA, await fresh(), { minRole: 'manager' }))).toBe(
        'forbidden',
      );
      expect(
        await codeOf(
          update(editorA, await fresh(), { publicationEndDate: new Date('2030-01-01') }),
        ),
      ).toBe('forbidden');

      // A scoped manager publishes and picks only a scope they hold.
      await update(managerA, await fresh(), { publicationStatus: 'published' });
      expect(
        await codeOf(
          update(managerA, await fresh(), { scope: { mode: 'own', scopeIds: [scopeB] } }),
        ),
      ).toBe('forbidden');
      // Someone with no right on the page cannot save it at all.
      const outsider = await makeActor('f-outsider', on('editor', scopeB));
      expect(await codeOf(update(outsider, await fresh(), { title: 'Non' }))).toBe('forbidden');
      expect(
        await codeOf(updatePage(db, admin, randomUUID(), { ...base('x'), expectedVersion: 1 })),
      ).toBe('not_found');
    });

    it('keeps an editor from opening up a page restricted above their rank, or moving it there', async () => {
      const scopeA = await makeScope('minrole-a');
      const admin = await makeActor('minrole-admin', on('admin'));
      const editorA = await makeActor('minrole-ea', on('editor', scopeA));
      const managerA = await makeActor('minrole-ma', on('manager', scopeA));
      const inScope = { scope: { mode: 'own', scopeIds: [scopeA] } };
      const restricted = await create(admin, 'minrole-restricted', {
        ...inScope,
        minRole: 'manager',
      });
      const open = await create(admin, 'minrole-open', { ...inScope, minRole: 'public' });
      const child = await create(admin, 'minrole-child', { parentId: restricted.page.id });
      const fresh = async (id: string) => await pageRecord(id);

      // Lowering the restriction, or removing it, is refused; the text can still be edited.
      expect(
        await codeOf(update(editorA, await fresh(restricted.page.id), { minRole: 'member' })),
      ).toBe('forbidden');
      expect(
        await codeOf(update(editorA, await fresh(restricted.page.id), { minRole: null })),
      ).toBe('forbidden');
      await update(editorA, await fresh(restricted.page.id), { title: 'Titre' });
      expect((await pageRow(restricted.page.id))!.minRole).toBe('manager');

      // A move changes the inherited role: out of a restricted parent, or into one, is refused.
      expect(
        await codeOf(update(editorA, await fresh(child.page.id), { parentId: open.page.id })),
      ).toBe('forbidden');
      const openChild = await create(admin, 'minrole-open-child', { parentId: open.page.id });
      expect(
        await codeOf(
          update(editorA, await fresh(openChild.page.id), { parentId: restricted.page.id }),
        ),
      ).toBe('forbidden');

      // A manager of the scope may do all of it.
      await update(managerA, await fresh(restricted.page.id), { minRole: 'member' });
      await update(managerA, await fresh(child.page.id), { parentId: open.page.id });
    });

    it('rewrites the paths of the page and its descendants and redirects the old ones', async () => {
      const admin = await makeActor('n-admin', on('admin'));
      const root = await create(admin, 'n-root', { publicationStatus: 'published' });
      const child = await create(admin, 'n-child', {
        parentId: root.page.id,
        publicationStatus: 'published',
      });
      const grandchild = await create(admin, 'n-grand', {
        parentId: child.page.id,
        publicationStatus: 'published',
      });
      const oldRoot = root.page.path;
      const oldChild = child.page.path;
      const oldGrand = grandchild.page.path;

      const renamed = await update(admin, root.page, { slug: label('n-new') });

      expect(renamed.page.path).toBe(label('n-new'));
      expect((await pageRow(child.page.id))!.path).toBe(`${label('n-new')}/${label('n-child')}`);
      expect((await pageRow(grandchild.page.id))!.path).toBe(
        `${label('n-new')}/${label('n-child')}/${label('n-grand')}`,
      );
      expect(await redirectsOf(root.page.id)).toEqual([oldRoot]);
      expect(await redirectsOf(child.page.id)).toEqual([oldChild]);
      expect(await redirectsOf(grandchild.page.id)).toEqual([oldGrand]);

      // A second rename does not build a chain: every old path points at the page itself.
      const again = await update(admin, await pageRecord(root.page.id), {
        slug: label('n-newer'),
      });
      expect(again.page.path).toBe(label('n-newer'));
      expect((await redirectsOf(root.page.id)).sort()).toEqual([oldRoot, label('n-new')].sort());
      expect(await findPageByPath(db, oldRoot)).toEqual({
        kind: 'redirect',
        to: label('n-newer'),
      });
      expect(await findPageByPath(db, `${label('n-new')}/${label('n-child')}`)).toEqual({
        kind: 'redirect',
        to: `${label('n-newer')}/${label('n-child')}`,
      });
    });

    it('leaves no redirect for a draft, and none for a title change', async () => {
      const admin = await makeActor('q-admin', on('admin'));
      const draft = await create(admin, 'q-draft');
      await update(admin, draft.page, { slug: label('q-draft-renamed') });
      expect(await redirectsOf(draft.page.id)).toEqual([]);

      const published = await create(admin, 'q-pub', { publicationStatus: 'published' });
      await update(admin, published.page, { title: 'Autre titre' });
      expect(await redirectsOf(published.page.id)).toEqual([]);
    });

    it('moves a page under another parent, rewrites the paths and redirects', async () => {
      const admin = await makeActor('o-admin', on('admin'));
      const from = await create(admin, 'o-from');
      const to = await create(admin, 'o-to');
      const page = await create(admin, 'o-page', {
        parentId: from.page.id,
        publicationStatus: 'published',
      });
      const leaf = await create(admin, 'o-leaf', {
        parentId: page.page.id,
        publicationStatus: 'published',
      });
      const second = await create(admin, 'o-sibling', { parentId: to.page.id });

      const moved = await update(admin, page.page, { parentId: to.page.id });

      expect(moved.page.path).toBe(`${label('o-to')}/${label('o-page')}`);
      expect(moved.page.position).toBe(second.page.position + 1);
      expect((await pageRow(leaf.page.id))!.path).toBe(
        `${label('o-to')}/${label('o-page')}/${label('o-leaf')}`,
      );
      expect(await redirectsOf(page.page.id)).toEqual([page.page.path]);
      expect(await redirectsOf(leaf.page.id)).toEqual([leaf.page.path]);
    });

    it('refuses to move a page under itself, under its descendant, or too deep', async () => {
      const admin = await makeActor('w-admin', on('admin'));
      const a = await create(admin, 'w-a');
      const b = await create(admin, 'w-b', { parentId: a.page.id });
      const x = await create(admin, 'w-x');
      const y = await create(admin, 'w-y', { parentId: x.page.id });

      expect(await codeOf(update(admin, a.page, { parentId: a.page.id }))).toBe('invalid_parent');
      expect(await codeOf(update(admin, a.page, { parentId: b.page.id }))).toBe('invalid_parent');
      // `a` with its child is 2 levels: under `y` (level 2) it would reach level 4.
      expect(await codeOf(update(admin, a.page, { parentId: y.page.id }))).toBe('max_depth');
      // A leaf fits under a level 2 page.
      await update(admin, await pageRecord(b.page.id), { parentId: y.page.id });
    });

    it('refuses a move that takes a path that exists, and a move outside the scope', async () => {
      const scopeA = await makeScope('t-a');
      const admin = await makeActor('t-admin', on('admin'));
      const editorA = await makeActor('t-ea', on('editor', scopeA));
      const target = await create(admin, 't-target');
      await create(admin, 't-same', { parentId: target.page.id, slug: label('same') });
      const mine = await create(admin, 't-mine', {
        slug: label('same'),
        scope: { mode: 'own', scopeIds: [scopeA] },
      });

      expect(await codeOf(update(admin, mine.page, { parentId: target.page.id }))).toBe(
        'slug_taken',
      );
      // The editor may edit the page but not create under a parent outside their scope.
      expect(await codeOf(update(editorA, mine.page, { parentId: target.page.id }))).toBe(
        'forbidden',
      );
    });

    it('gives the path of a redirect back to the page that takes it', async () => {
      const admin = await makeActor('y-admin', on('admin'));
      const first = await create(admin, 'y-first', { publicationStatus: 'published' });
      const oldPath = first.page.path;
      await update(admin, first.page, { slug: label('y-moved') });
      expect(await redirectsOf(first.page.id)).toEqual([oldPath]);

      // A new page takes the old path: the redirect goes, the page wins.
      const taker = await create(admin, 'y-first');
      expect(taker.page.path).toBe(oldPath);
      expect(await redirectsOf(first.page.id)).toEqual([]);
      expect(await findPageByPath(db, oldPath)).toMatchObject({ kind: 'page' });
    });

    describe('repositionPage', () => {
      const reposition = (
        actor: Actor,
        page: { id: string },
        parentId: string | null,
        afterId: string | null,
      ) => repositionPage(db, actor, page.id, { parentId, afterId });
      /** The ids under a parent, in sibling order. */
      const orderOf = async (parentId: string) =>
        (await db.select().from(pages).where(eq(pages.parentId, parentId)))
          .sort((a, b) => a.position - b.position)
          .map((row) => row.id);

      it('reorders under the same parent: first, middle and last, and does nothing when already there', async () => {
        const admin = await makeActor('rp-admin', on('admin'));
        const parent = await create(admin, 'rp-parent');
        const one = await create(admin, 'rp-one', { parentId: parent.page.id });
        const two = await create(admin, 'rp-two', { parentId: parent.page.id });
        const three = await create(admin, 'rp-three', { parentId: parent.page.id });
        const id = (saved: { page: { id: string } }) => saved.page.id;

        expect(await reposition(admin, three.page, parent.page.id, null)).toEqual({
          moved: true,
          pathChanged: false,
        });
        expect(await orderOf(parent.page.id)).toEqual([id(three), id(one), id(two)]);
        await reposition(admin, three.page, parent.page.id, id(one));
        expect(await orderOf(parent.page.id)).toEqual([id(one), id(three), id(two)]);
        await reposition(admin, one.page, parent.page.id, id(two));
        expect(await orderOf(parent.page.id)).toEqual([id(three), id(two), id(one)]);

        // Already there: after its own predecessor, or first when it is first.
        expect(await reposition(admin, two.page, parent.page.id, id(three))).toEqual({
          moved: false,
          pathChanged: false,
        });
        expect((await reposition(admin, three.page, parent.page.id, null)).moved).toBe(false);
        // A reorder changes no path and leaves the version alone.
        expect(await pageRow(one.page.id)).toMatchObject({
          path: one.page.path,
          version: one.page.version,
        });
        expect(
          (await db.select().from(pages).where(eq(pages.parentId, parent.page.id)))
            .map((row) => row.position)
            .sort(),
        ).toEqual([0, 1, 2]);
      });

      it('moves a page and its descendants under another parent, at the dropped place', async () => {
        const admin = await makeActor('rm-admin', on('admin'));
        const from = await create(admin, 'rm-from');
        const to = await create(admin, 'rm-to');
        const first = await create(admin, 'rm-first', { parentId: to.page.id });
        const second = await create(admin, 'rm-second', { parentId: to.page.id });
        const page = await create(admin, 'rm-page', {
          parentId: from.page.id,
          publicationStatus: 'published',
        });
        const leaf = await create(admin, 'rm-leaf', {
          parentId: page.page.id,
          publicationStatus: 'published',
        });
        const draft = await create(admin, 'rm-draft', { parentId: page.page.id });

        const result = await reposition(admin, page.page, to.page.id, first.page.id);

        expect(result).toEqual({ moved: true, pathChanged: true });
        expect(await orderOf(to.page.id)).toEqual([first.page.id, page.page.id, second.page.id]);
        const newPath = `${label('rm-to')}/${label('rm-page')}`;
        expect(await pageRow(page.page.id)).toMatchObject({
          parentId: to.page.id,
          path: newPath,
          version: page.page.version + 1,
        });
        expect((await pageRow(leaf.page.id))!.path).toBe(`${newPath}/${label('rm-leaf')}`);
        expect((await pageRow(draft.page.id))!.path).toBe(`${newPath}/${label('rm-draft')}`);
        // The old addresses of the public pages redirect; a draft was never public.
        expect(await redirectsOf(page.page.id)).toEqual([page.page.path]);
        expect(await redirectsOf(leaf.page.id)).toEqual([leaf.page.path]);
        expect(await redirectsOf(draft.page.id)).toEqual([]);
        // The version bump makes a form opened before the move conflict.
        expect(await codeOf(update(admin, page.page, { title: 'Ancien formulaire' }))).toBe(
          'conflict',
        );
      });

      it('takes a root page under a parent and back to the root, first', async () => {
        const admin = await makeActor('rr-admin', on('admin'));
        const parent = await create(admin, 'rr-parent');
        const page = await create(admin, 'rr-page');

        await reposition(admin, page.page, parent.page.id, null);
        expect((await pageRow(page.page.id))!.path).toBe(
          `${label('rr-parent')}/${label('rr-page')}`,
        );
        await reposition(admin, page.page, null, null);
        expect(await pageRow(page.page.id)).toMatchObject({
          parentId: null,
          path: label('rr-page'),
        });
      });

      it('gives a path back to the page that takes it, as a move through the form does', async () => {
        const admin = await makeActor('rd-admin', on('admin'));
        const parent = await create(admin, 'rd-parent');
        const old = await create(admin, 'rd-s', {
          parentId: parent.page.id,
          publicationStatus: 'published',
        });
        await update(admin, old.page, { slug: label('rd-t') });
        expect(await redirectsOf(old.page.id)).toEqual([old.page.path]);

        const taker = await create(admin, 'rd-s');
        await reposition(admin, taker.page, parent.page.id, null);

        expect((await pageRow(taker.page.id))!.path).toBe(old.page.path);
        expect(await redirectsOf(old.page.id)).toEqual([]);
      });

      it('refuses the home page, a parent inside the subtree, a fourth level and a taken slug', async () => {
        const admin = await makeActor('rf-admin', on('admin'));
        const a = await create(admin, 'rf-a');
        const b = await create(admin, 'rf-b', { parentId: a.page.id });
        const x = await create(admin, 'rf-x');
        const y = await create(admin, 'rf-y', { parentId: x.page.id });

        expect(await codeOf(reposition(admin, a.page, a.page.id, null))).toBe('invalid_parent');
        expect(await codeOf(reposition(admin, a.page, b.page.id, null))).toBe('invalid_parent');
        expect(await codeOf(reposition(admin, a.page, randomUUID(), null))).toBe('invalid_parent');
        // `a` and its child are 2 levels: under `y` (level 2) they would reach level 4.
        expect(await codeOf(reposition(admin, a.page, y.page.id, null))).toBe('max_depth');
        await reposition(admin, b.page, y.page.id, null);

        const target = await create(admin, 'rf-target');
        await create(admin, 'rf-same', { parentId: target.page.id, slug: label('rf-shared') });
        const mine = await create(admin, 'rf-mine', { slug: label('rf-shared') });
        expect(await codeOf(reposition(admin, mine.page, target.page.id, null))).toBe('slug_taken');
        // Nothing changed.
        expect(await pageRow(mine.page.id)).toMatchObject({ parentId: null, path: mine.page.path });

        await setAsideHome();
        const home = await create(admin, '');
        expect(await codeOf(reposition(admin, home.page, a.page.id, null))).toBe('home_page');
        expect(await codeOf(reposition(admin, home.page, null, null))).toBe('home_page');
        await deleteHome();
      });

      it('refuses an anchor that is not a child of the parent, and malformed input', async () => {
        const admin = await makeActor('ra-admin', on('admin'));
        const parent = await create(admin, 'ra-parent');
        const other = await create(admin, 'ra-other');
        const stranger = await create(admin, 'ra-stranger', { parentId: other.page.id });
        const page = await create(admin, 'ra-page', { parentId: parent.page.id });

        expect(await codeOf(reposition(admin, page.page, parent.page.id, stranger.page.id))).toBe(
          'invalid_position',
        );
        expect(await codeOf(reposition(admin, page.page, parent.page.id, page.page.id))).toBe(
          'invalid_position',
        );
        expect(await codeOf(reposition(admin, page.page, parent.page.id, randomUUID()))).toBe(
          'invalid_position',
        );
        expect(await codeOf(repositionPage(db, admin, page.page.id, { parentId: 'x' }))).toBe(
          'invalid_input',
        );
        expect(
          await codeOf(repositionPage(db, admin, 'not-an-id', { parentId: null, afterId: null })),
        ).toBe('not_found');
        expect(await codeOf(reposition(admin, { id: randomUUID() }, null, null))).toBe('not_found');
        expect(await pageRow(page.page.id)).toMatchObject({ parentId: parent.page.id });
      });

      it('checks the rights like the page form: the edit right on the page and on the new parent', async () => {
        const scopeA = await makeScope('rs-a');
        const admin = await makeActor('rs-admin', on('admin'));
        const editorA = await makeActor('rs-ea', on('editor', scopeA));
        const viewerOnly = await makeActor('rs-viewer');
        const inScope = { scope: { mode: 'own', scopeIds: [scopeA] } };
        const mine = await create(admin, 'rs-mine', inScope);
        const mineParent = await create(admin, 'rs-mine-parent', inScope);
        const outside = await create(admin, 'rs-outside');

        expect(await codeOf(reposition(viewerOnly, mine.page, null, null))).toBe('forbidden');
        // The editor may edit the page, but not create under a parent outside their scope.
        expect(await codeOf(reposition(editorA, mine.page, outside.page.id, null))).toBe(
          'forbidden',
        );
        await reposition(editorA, mine.page, mineParent.page.id, null);
        expect((await pageRow(mine.page.id))!.parentId).toBe(mineParent.page.id);
      });

      it('keeps an editor from moving a page into or out of a restricted parent', async () => {
        const scopeA = await makeScope('rq-a');
        const admin = await makeActor('rq-admin', on('admin'));
        const editorA = await makeActor('rq-ea', on('editor', scopeA));
        const managerA = await makeActor('rq-ma', on('manager', scopeA));
        const inScope = { scope: { mode: 'own', scopeIds: [scopeA] } };
        const restricted = await create(admin, 'rq-restricted', { ...inScope, minRole: 'manager' });
        const open = await create(admin, 'rq-open', { ...inScope, minRole: 'public' });
        const child = await create(admin, 'rq-child', { parentId: restricted.page.id });
        const openChild = await create(admin, 'rq-open-child', { parentId: open.page.id });

        // The role is inherited: out of a restricted parent opens the page up, into one restricts it.
        expect(await codeOf(reposition(editorA, child.page, open.page.id, null))).toBe('forbidden');
        expect(await codeOf(reposition(editorA, openChild.page, restricted.page.id, null))).toBe(
          'forbidden',
        );
        expect((await pageRow(child.page.id))!.parentId).toBe(restricted.page.id);
        await reposition(managerA, child.page, open.page.id, null);
        expect((await pageRow(child.page.id))!.parentId).toBe(open.page.id);
      });

      it('keeps the order of the pages a person cannot see', async () => {
        const scopeA = await makeScope('rh-a');
        const scopeB = await makeScope('rh-b');
        const admin = await makeActor('rh-admin', on('admin'));
        const editorA = await makeActor('rh-ea', on('editor', scopeA));
        const parent = await create(admin, 'rh-parent');
        const inA = { parentId: parent.page.id, scope: { mode: 'own', scopeIds: [scopeA] } };
        const mine = await create(admin, 'rh-mine', inA);
        const hidden = await create(admin, 'rh-hidden', {
          parentId: parent.page.id,
          scope: { mode: 'own', scopeIds: [scopeB] },
        });
        const last = await create(admin, 'rh-last', inA);

        // The editor sees `mine` then `last`: dropping `mine` after `last` puts it last of all.
        await reposition(editorA, mine.page, parent.page.id, last.page.id);
        expect(await orderOf(parent.page.id)).toEqual([hidden.page.id, last.page.id, mine.page.id]);
        // Dropping it first puts it before the hidden page too, which keeps its place after it.
        await reposition(editorA, mine.page, parent.page.id, null);
        expect(await orderOf(parent.page.id)).toEqual([mine.page.id, hidden.page.id, last.page.id]);
      });

      it('ends in a consistent tree when several drops arrive at once', async () => {
        const admin = await makeActor('rc-admin', on('admin'));
        const parent = await create(admin, 'rc-parent');
        const other = await create(admin, 'rc-other');
        const kids = [];
        for (const name of ['rc-1', 'rc-2', 'rc-3', 'rc-4']) {
          kids.push(await create(admin, name, { parentId: parent.page.id }));
        }

        await Promise.all([
          reposition(admin, kids[0]!.page, parent.page.id, kids[3]!.page.id),
          reposition(admin, kids[3]!.page, parent.page.id, null),
          reposition(admin, kids[1]!.page, other.page.id, null),
          reposition(admin, kids[2]!.page, other.page.id, null),
        ]);

        for (const owner of [parent, other]) {
          const children = await db.select().from(pages).where(eq(pages.parentId, owner.page.id));
          const positions = children.map((row) => row.position).sort();
          expect(new Set(positions).size).toBe(positions.length);
          for (const child of children) {
            expect(child.path).toBe(`${owner.page.path}/${child.slug}`);
          }
        }
        expect(await orderOf(other.page.id)).toHaveLength(2);
        expect(await orderOf(parent.page.id)).toHaveLength(2);
      });
    });

    it('deletes a leaf with its layout, blocks and redirects, and refuses a page with children', async () => {
      const admin = await makeActor('x-admin', on('admin'));
      const parent = await create(admin, 'x-parent', { publicationStatus: 'published' });
      const leaf = await create(
        admin,
        'x-leaf',
        { parentId: parent.page.id, publicationStatus: 'published' },
        { expectedVersion: 1, blocks: [block('Contenu')] },
      );
      await update(admin, leaf.page, { slug: label('x-leaf-renamed') });
      expect(await redirectsOf(leaf.page.id)).toHaveLength(1);

      expect(await codeOf(deletePage(db, admin, parent.page.id))).toBe('has_children');

      await deletePage(db, admin, leaf.page.id);
      expect(await pageRow(leaf.page.id)).toBeUndefined();
      expect(await redirectsOf(leaf.page.id)).toEqual([]);
      expect(await db.select().from(layouts).where(eq(layouts.id, leaf.page.layoutId))).toEqual([]);
      expect(
        await db.select().from(layoutBlocks).where(eq(layoutBlocks.layoutId, leaf.page.layoutId)),
      ).toEqual([]);

      await deletePage(db, admin, parent.page.id);
      expect(await codeOf(deletePage(db, admin, parent.page.id))).toBe('not_found');
    });

    it('lets an author delete their own draft, and nobody below a manager anything else', async () => {
      const scopeA = await makeScope('e-a');
      const admin = await makeActor('e-admin', on('admin'));
      const editorA = await makeActor('e-ea', on('editor', scopeA));
      const otherEditor = await makeActor('e-other', on('editor', scopeA));
      const managerA = await makeActor('e-ma', on('manager', scopeA));
      const root = await create(admin, 'e-root', { scope: { mode: 'own', scopeIds: [scopeA] } });

      const mine = await create(editorA, 'e-mine', { parentId: root.page.id });
      const theirs = await create(otherEditor, 'e-theirs', { parentId: root.page.id });
      const published = await create(managerA, 'e-published', {
        parentId: root.page.id,
        publicationStatus: 'published',
      });

      expect(await codeOf(deletePage(db, editorA, theirs.page.id))).toBe('forbidden');
      expect(await codeOf(deletePage(db, editorA, published.page.id))).toBe('forbidden');
      await deletePage(db, editorA, mine.page.id);
      await deletePage(db, managerA, theirs.page.id);
      await deletePage(db, managerA, published.page.id);
    });

    it('lets only a global admin delete the home page', async () => {
      const admin = await makeActor('hd-admin', on('admin'));
      const manager = await makeActor('hd-manager', on('manager'));
      await setAsideHome();
      const home = await create(manager, '');

      expect(await codeOf(deletePage(db, manager, home.page.id))).toBe('home_page');
      await deletePage(db, admin, home.page.id);
    });

    it('commits and rolls back with the transaction of its caller', async () => {
      const admin = await makeActor('tx-admin', on('admin'));
      const sentinel = new Error('rolled back');

      await expect(
        db.transaction(async (tx) => {
          const saved = await createPage(tx, admin, base('tx-rolled'));
          pageIds.push(saved.page.id);
          layoutIds.push(saved.page.layoutId);
          throw sentinel;
        }),
      ).rejects.toBe(sentinel);
      expect(
        await db
          .select()
          .from(pages)
          .where(eq(pages.slug, label('tx-rolled'))),
      ).toEqual([]);

      await db.transaction(async (tx) => {
        const saved = await createPage(tx, admin, base('tx-kept'));
        pageIds.push(saved.page.id);
        layoutIds.push(saved.page.layoutId);
      });
      expect(
        await db
          .select()
          .from(pages)
          .where(eq(pages.slug, label('tx-kept'))),
      ).toHaveLength(1);
    });

    it('protects the SEO image of a page in the library', async () => {
      // See media.server.test.ts for deleting and restricting an image a page uses.
      const image = await makeImage('public', 'guard');
      const admin = await makeActor('guard-admin', on('admin'));
      const page = await create(admin, 'guard', { seoImageId: image.id });
      expect(
        await db
          .select()
          .from(pages)
          .where(and(eq(pages.id, page.page.id), eq(pages.seoImageId, image.id))),
      ).toHaveLength(1);
    });
  });
});
