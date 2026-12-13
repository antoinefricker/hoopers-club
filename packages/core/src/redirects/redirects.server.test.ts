import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Actor } from '../access/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { RedirectError, type RedirectErrorCode } from './errors';
import { createRedirect, deleteRedirect, updateRedirect } from './mutations.server';
import { listRedirectsPage, searchRedirectTargets } from './queries.server';

const { layouts, pages, redirects } = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('redirects module (database)', () => {
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  const pageIds: string[] = [];
  const layoutIds: string[] = [];

  afterAll(async () => {
    try {
      await cleanUpAfterTests(async () => {
        // Redirects go with their pages (cascade).
        await db.delete(redirects).where(like(redirects.fromPath, `%-${suffix}`));
        await db.delete(pages).where(inArray(pages.id, pageIds));
        await db.delete(layouts).where(inArray(layouts.id, layoutIds));
      });
    } finally {
      await close();
    }
  });

  const admin: Actor = { userId: label('admin'), assignments: [{ role: 'admin', scopeId: null }] };
  const manager: Actor = {
    userId: label('manager'),
    assignments: [{ role: 'manager', scopeId: null }],
  };

  async function makePage(slug: string, status: 'draft' | 'published' | 'withdrawn' = 'published') {
    const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
    layoutIds.push(layout!.id);
    const path = label(slug);
    const [page] = await db
      .insert(pages)
      .values({
        layoutId: layout!.id,
        slug: path,
        path,
        position: 0,
        title: `Title ${path}`,
        publicationStatus: status,
      })
      .returning();
    pageIds.push(page!.id);
    return page!;
  }

  async function refusal(promise: Promise<unknown>): Promise<RedirectErrorCode | undefined> {
    try {
      await promise;
    } catch (error) {
      if (error instanceof RedirectError) return error.code;
      throw error;
    }
    return undefined;
  }

  describe('createRedirect', () => {
    it('creates a redirect to a page, with a normalized address', async () => {
      const page = await makePage('create-target');
      const created = await createRedirect(db, admin, {
        fromPath: `/Old-Create-${suffix}/`,
        pageId: page.id,
      });
      expect(created.fromPath).toBe(`old-create-${suffix}`);
      expect(created.pageId).toBe(page.id);
    });

    it('is for an admin only', async () => {
      const page = await makePage('forbidden-target');
      expect(
        await refusal(
          createRedirect(db, manager, { fromPath: label('old-forbidden'), pageId: page.id }),
        ),
      ).toBe('forbidden');
    });

    it('refuses a draft, a missing page and a malformed input', async () => {
      const draft = await makePage('draft-target', 'draft');
      expect(
        await refusal(
          createRedirect(db, admin, { fromPath: label('old-draft'), pageId: draft.id }),
        ),
      ).toBe('invalid_target');
      expect(
        await refusal(
          createRedirect(db, admin, { fromPath: label('old-ghost'), pageId: randomUUID() }),
        ),
      ).toBe('invalid_target');
      expect(await refusal(createRedirect(db, admin, { fromPath: 'x' }))).toBe('invalid_input');
      const page = await makePage('malformed-target');
      expect(await refusal(createRedirect(db, admin, { fromPath: 'a b', pageId: page.id }))).toBe(
        'invalid_path',
      );
      expect(await refusal(createRedirect(db, admin, { fromPath: 'admin', pageId: page.id }))).toBe(
        'reserved_path',
      );
    });

    it('refuses an address that a page or another redirect uses', async () => {
      const page = await makePage('taken-target');
      const other = await makePage('taken-other');
      expect(
        await refusal(createRedirect(db, admin, { fromPath: other.path, pageId: page.id })),
      ).toBe('path_taken');
      const from = label('old-taken');
      await createRedirect(db, admin, { fromPath: from, pageId: page.id });
      expect(await refusal(createRedirect(db, admin, { fromPath: from, pageId: other.id }))).toBe(
        'from_path_taken',
      );
    });
  });

  describe('updateRedirect', () => {
    it('changes the address and the target, and may keep its own address', async () => {
      const first = await makePage('update-first');
      const second = await makePage('update-second');
      const created = await createRedirect(db, admin, {
        fromPath: label('old-update'),
        pageId: first.id,
      });

      const kept = await updateRedirect(db, admin, created.id, {
        fromPath: label('old-update'),
        pageId: second.id,
      });
      expect(kept.pageId).toBe(second.id);

      const moved = await updateRedirect(db, admin, created.id, {
        fromPath: label('older-update'),
        pageId: second.id,
      });
      expect(moved.fromPath).toBe(label('older-update'));
    });

    it('refuses an address of another redirect, a draft target, a stranger and a missing redirect', async () => {
      const page = await makePage('update-rules');
      const draft = await makePage('update-draft', 'draft');
      const a = await createRedirect(db, admin, { fromPath: label('old-a'), pageId: page.id });
      await createRedirect(db, admin, { fromPath: label('old-b'), pageId: page.id });

      expect(
        await refusal(
          updateRedirect(db, admin, a.id, { fromPath: label('old-b'), pageId: page.id }),
        ),
      ).toBe('from_path_taken');
      expect(
        await refusal(
          updateRedirect(db, admin, a.id, { fromPath: label('old-a'), pageId: draft.id }),
        ),
      ).toBe('invalid_target');
      expect(
        await refusal(
          updateRedirect(db, manager, a.id, { fromPath: label('old-a'), pageId: page.id }),
        ),
      ).toBe('forbidden');
      expect(
        await refusal(
          updateRedirect(db, admin, randomUUID(), { fromPath: label('old-a'), pageId: page.id }),
        ),
      ).toBe('not_found');
      expect(
        await refusal(
          updateRedirect(db, admin, 'nope', { fromPath: label('old-a'), pageId: page.id }),
        ),
      ).toBe('not_found');
    });
  });

  describe('deleteRedirect', () => {
    it('deletes a redirect, and refuses a stranger and an unknown id', async () => {
      const page = await makePage('delete-target');
      const created = await createRedirect(db, admin, {
        fromPath: label('old-delete'),
        pageId: page.id,
      });

      expect(await refusal(deleteRedirect(db, manager, created.id))).toBe('forbidden');
      await deleteRedirect(db, admin, created.id);
      expect(await db.select().from(redirects).where(eq(redirects.id, created.id))).toEqual([]);
      expect(await refusal(deleteRedirect(db, admin, created.id))).toBe('not_found');
      expect(await refusal(deleteRedirect(db, admin, 'nope'))).toBe('not_found');
    });
  });

  describe('queries', () => {
    it('lists redirects newest first, searches them and pages them', async () => {
      const page = await makePage('list-target');
      for (const name of ['one', 'two', 'three']) {
        await createRedirect(db, admin, { fromPath: label(`list-${name}`), pageId: page.id });
      }

      const all = await listRedirectsPage(db, { query: page.path });
      expect(all.total).toBe(3);
      expect(all.redirects.map((row) => row.fromPath)).toEqual([
        label('list-three'),
        label('list-two'),
        label('list-one'),
      ]);
      expect(all.redirects[0]!.page).toEqual({
        id: page.id,
        title: page.title,
        path: page.path,
        isDraft: false,
      });

      const second = await listRedirectsPage(db, { query: page.path, pageSize: 2, page: 2 });
      expect(second.redirects.map((row) => row.fromPath)).toEqual([label('list-one')]);
      expect(second.total).toBe(3);

      // The search also matches the title and the path of the target.
      expect((await listRedirectsPage(db, { query: page.title })).total).toBeGreaterThanOrEqual(3);
      expect((await listRedirectsPage(db, { query: 'no-such-redirect-anywhere' })).total).toBe(0);
    });

    it('searches target pages and leaves out drafts', async () => {
      const published = await makePage('search-published');
      await makePage('search-draft', 'draft');
      const withdrawn = await makePage('search-withdrawn', 'withdrawn');

      const found = await searchRedirectTargets(db, suffix);
      const ids = found.map((target) => target.id);
      expect(ids).toContain(published.id);
      expect(ids).toContain(withdrawn.id);
      expect(found.some((target) => target.path === label('search-draft'))).toBe(false);
    });
  });
});
