import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import { createMemoryStorage } from '../media/memory-storage.server';
import { variantKey } from '../media/process.server';
import {
  findPageByPath,
  getPageForEditing,
  getPageForViewer,
  listPageTree,
  listParentOptions,
} from './queries.server';
import type { PageScopeMode, PublicationStatus } from './types';

const { layouts, layoutBlocks, pages, redirects, images, scopes, user } = schema;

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

  afterAll(async () => {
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
    await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
    await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
    await db.delete(user).where(like(user.id, `%-${suffix}`));
    await close();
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
      .values({ name: label(name) })
      .returning({ id: scopes.id });
    return created!.id;
  }

  async function makeImage(minRole: Role, name: string) {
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
    scopeId?: string | null;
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
        scopeId: seed.scopeId ?? null,
        minRole: seed.minRole ?? null,
        seoTitle: seed.seoTitle,
        seoDescription: seed.seoDescription,
        seoImageId: seed.seoImageId,
        createdBy: seed.createdBy ?? null,
      })
      .returning();
    pageIds.push(page!.id);
    return page!;
  }

  const now = new Date('2026-06-15T12:00:00Z');

  describe('listPageTree and listParentOptions', () => {
    it('lists a 3-level tree in sibling order with depths and flags', async () => {
      const scopeA = await makeScope('tree-a');
      const club = await makePage({
        slug: 'club',
        position: 1,
        scopeMode: 'scope',
        scopeId: scopeA,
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
      const byId = Object.fromEntries(mine.map((item) => [item.id, item]));
      expect(byId[club.id]).toMatchObject({
        hasChildren: true,
        canMoveUp: true,
        canMoveDown: false,
        canPublish: true,
        canDelete: true,
        effective: { scopeId: scopeA, minRole: 'public' },
      });
      expect(byId[news.id]).toMatchObject({ canMoveUp: false, canMoveDown: true });
      expect(byId[u13.id]).toMatchObject({ hasChildren: false, effective: { scopeId: scopeA } });
    });

    it('shows a scoped editor only the pages of their scope', async () => {
      const scopeA = await makeScope('scoped-a');
      const scopeB = await makeScope('scoped-b');
      const inA = await makePage({ slug: 'in-a', scopeMode: 'scope', scopeId: scopeA });
      const childOfA = await makePage({ slug: 'child-a', parent: inA });
      const inB = await makePage({ slug: 'in-b', scopeMode: 'scope', scopeId: scopeB });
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
      const inA = await makePage({ slug: 'opt-in-a', scopeMode: 'scope', scopeId: scopeA });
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
        scopeMode: 'scope',
        scopeId: scopeA,
        minRole: 'member',
      });
      const page = await makePage({ slug: 'edit-page', parent });

      const result = await getPageForEditing(db, admin, page.id);

      expect(result).toMatchObject({
        page: { id: page.id, version: 1 },
        effective: { scopeId: scopeA, minRole: 'member' },
        inherited: { scopeId: scopeA, minRole: 'member' },
        depth: 2,
        hasChildren: false,
        canPublish: true,
        canDelete: true,
        canBeRoot: true,
      });
      expect(result!.parentOptions.map((option) => option.id)).toContain(parent.id);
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
        scopeMode: 'scope',
        scopeId: scopeA,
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
        scopeMode: 'scope',
        scopeId: scopeA,
        minRole: 'editor',
      });
      expect((await view(person('ea', on('editor', scopeA)), page.path)).kind).toBe('page');
      expect(await view(person('eb', on('editor', scopeB)), page.path)).toEqual({
        kind: 'forbidden',
      });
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
});
