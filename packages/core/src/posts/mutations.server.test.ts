import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { deleteScope } from '../access/mutations.server';
import type { Actor, Assignment, Role } from '../access/types';
import { LayoutError } from '../layouts/errors';
import { cleanUpAfterTests } from '../test-cleanup';
import { lockMenus } from '../test-site-settings-lock';
import { PostError, TaxonomyError } from './errors';
import {
  createCategory,
  createPost,
  createTag,
  deleteCategory,
  deletePost,
  deleteTag,
  updateCategory,
  updatePost,
  updateTag,
} from './mutations.server';
import { getPostForEditing } from './queries.server';

const {
  categories,
  images,
  imageScopes,
  layoutBlocks,
  layouts,
  menuItems,
  menus,
  postCategories,
  posts,
  postScopes,
  roleAssignments,
  postTags,
  scopes,
  tags,
  user,
} = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('post mutations (database)', () => {
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;

  afterAll(async () => {
    try {
      await cleanUpAfterTests(async () => {
        const mine = await db
          .select({ layoutId: posts.layoutId })
          .from(posts)
          .where(like(posts.slug, `%-${suffix}`));
        await db.delete(menuItems).where(like(menuItems.label, `%-${suffix}`));
        await db.delete(posts).where(like(posts.slug, `%-${suffix}`));
        if (mine.length > 0) {
          await db.delete(layouts).where(
            inArray(
              layouts.id,
              mine.map((row) => row.layoutId),
            ),
          );
        }
        await db.delete(categories).where(like(categories.slug, `%-${suffix}`));
        await db.delete(tags).where(like(tags.slug, `%-${suffix}`));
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
  async function person(name: string, ...assignments: Assignment[]): Promise<Actor> {
    const id = label(name);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    return { userId: id, assignments };
  }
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
        altText: name,
        mimeType: 'image/png',
        sizeBytes: 1,
        width: 8,
        height: 8,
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

  const start = new Date('2026-06-01T10:00:00Z');
  const input = (slug: string, extra: Record<string, unknown> = {}) => ({
    title: `Titre ${slug}`,
    slug: label(slug),
    excerpt: null,
    publicationStatus: 'draft',
    publicationStartDate: null,
    publicationEndDate: null,
    scopeIds: [],
    minRole: 'public',
    categoryIds: [],
    tagIds: [],
    seoTitle: null,
    seoDescription: null,
    seoImageId: null,
    ...extra,
  });
  const failure = async (attempt: Promise<unknown>) =>
    attempt.then(
      () => null,
      (e: unknown) => e,
    );
  const makeCategory = async (admin: Actor, name: string) =>
    createCategory(db, admin, { slug: label(name), label: `Catégorie ${label(name)}` });
  const makeTag = async (admin: Actor, name: string) =>
    createTag(db, admin, { slug: label(name), label: `Étiquette ${label(name)}` });

  describe('createPost', () => {
    it('creates a draft with its layout, its categories and its tags', async () => {
      const admin = await person('c-admin', on('admin'));
      const category = await makeCategory(admin, 'c-cat');
      const tag = await makeTag(admin, 'c-tag');
      const { post, layout } = await createPost(
        db,
        admin,
        input('c-draft', { categoryIds: [category.id], tagIds: [tag.id], excerpt: ' Résumé ' }),
        {
          expectedVersion: 0,
          blocks: [
            {
              id: randomUUID(),
              type: 'markdown',
              minRole: 'public',
              data: { markdown: 'Bonjour' },
            },
          ],
        },
      );
      expect(post).toMatchObject({
        version: 1,
        publicationStatus: 'draft',
        excerpt: 'Résumé',
        createdBy: admin.userId,
      });
      expect(layout.blocks).toHaveLength(1);
      const editable = await getPostForEditing(db, admin, post.id);
      expect(editable!.categories.map((item) => item.id)).toEqual([category.id]);
      expect(editable!.tags.map((item) => item.id)).toEqual([tag.id]);
    });

    it('creates a post without blocks', async () => {
      const editor = await person('c-editor', on('editor'));
      const { post, layout } = await createPost(db, editor, input('c-empty'));
      expect(post.version).toBe(1);
      expect(layout.blocks).toEqual([]);
    });

    it('lets a manager publish, and refuses an editor', async () => {
      const manager = await person('c-manager', on('manager'));
      const editor = await person('c-editor-pub', on('editor'));
      const published = input('c-published', {
        publicationStatus: 'published',
        publicationStartDate: start,
      });
      expect((await createPost(db, manager, published)).post.publicationStatus).toBe('published');
      expect(
        await failure(createPost(db, editor, { ...published, slug: label('c-refused') })),
      ).toMatchObject({
        code: 'forbidden',
        reason: 'insufficient_role',
      });
    });

    it('refuses a published post with no start date, and an end before the start', async () => {
      const manager = await person('c-dates', on('manager'));
      expect(
        await failure(
          createPost(db, manager, input('c-nodate', { publicationStatus: 'published' })),
        ),
      ).toMatchObject({
        code: 'invalid_publication_dates',
      });
      expect(
        await failure(
          createPost(
            db,
            manager,
            input('c-order', { publicationStartDate: start, publicationEndDate: start }),
          ),
        ),
      ).toMatchObject({ code: 'invalid_publication_dates' });
    });

    it('needs a scope for a scoped person, and keeps the post in it', async () => {
      const scopeId = await makeScope('c-scope');
      const scoped = await person('c-scoped', on('editor', scopeId));
      expect(await failure(createPost(db, scoped, input('c-unscoped')))).toMatchObject({
        code: 'forbidden',
        reason: 'out_of_scope',
      });
      const { post } = await createPost(
        db,
        scoped,
        input('c-scoped-post', { scopeIds: [scopeId] }),
      );
      expect(post.scopeIds).toEqual([scopeId]);
      const otherScope = await makeScope('c-other');
      expect(
        await failure(createPost(db, scoped, input('c-other-post', { scopeIds: [otherScope] }))),
      ).toMatchObject({
        code: 'forbidden',
      });
    });

    it('keeps several scopes, and refuses a scope the person does not hold', async () => {
      const scopeA = await makeScope('c-multi-a');
      const scopeB = await makeScope('c-multi-b');
      const scopeC = await makeScope('c-multi-c');
      const both = await person('c-multi', on('editor', scopeA), on('editor', scopeB));
      const { post } = await createPost(db, both, input('c-multi', { scopeIds: [scopeA, scopeB] }));
      expect([...post.scopeIds].sort()).toEqual([scopeA, scopeB].sort());
      const stored = await db.select().from(postScopes).where(eq(postScopes.postId, post.id));
      expect(stored.map((row) => row.scopeId).sort()).toEqual([scopeA, scopeB].sort());

      // One scope held is not enough: every scope given must be held.
      expect(
        await failure(createPost(db, both, input('c-multi-bad', { scopeIds: [scopeA, scopeC] }))),
      ).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      expect(
        await db
          .select()
          .from(posts)
          .where(eq(posts.slug, label('c-multi-bad'))),
      ).toHaveLength(0);
    });

    it('refuses a repeated scope and more than 20 scopes', async () => {
      const admin = await person('c-dup', on('admin'));
      const scopeId = await makeScope('c-dup-scope');
      expect(
        await failure(createPost(db, admin, input('c-dup', { scopeIds: [scopeId, scopeId] }))),
      ).toMatchObject({ code: 'invalid_input' });
      const many = Array.from({ length: 21 }, () => randomUUID());
      expect(
        await failure(createPost(db, admin, input('c-many', { scopeIds: many }))),
      ).toMatchObject({ code: 'invalid_input' });
    });

    it('caps the minimum role at the rank of the person', async () => {
      const editor = await person('c-rank', on('editor'));
      expect(
        await failure(createPost(db, editor, input('c-high', { minRole: 'manager' }))),
      ).toMatchObject({
        code: 'forbidden',
        reason: 'above_own_rank',
      });
      expect(
        (await createPost(db, editor, input('c-ok', { minRole: 'member' }))).post.minRole,
      ).toBe('member');
    });

    it('refuses a slug that is taken, or invalid', async () => {
      const admin = await person('c-slug', on('admin'));
      await createPost(db, admin, input('c-dup'));
      expect(await failure(createPost(db, admin, input('c-dup')))).toMatchObject({
        code: 'slug_taken',
      });
      expect(
        await failure(createPost(db, admin, input('c-bad', { slug: 'Pas Valide' }))),
      ).toMatchObject({
        code: 'invalid_slug',
      });
      expect(
        await failure(createPost(db, admin, input('c-empty-slug', { slug: '' }))),
      ).toMatchObject({
        code: 'invalid_slug',
      });
    });

    it('leaves nothing behind when a part of it is refused', async () => {
      const admin = await person('c-atomic', on('admin'));
      const layoutsOf = async () =>
        (
          await db
            .select({ id: layouts.id })
            .from(layouts)
            .where(eq(layouts.createdBy, admin.userId))
        ).length;
      await createPost(db, admin, input('c-atomic-1'));
      expect(await layoutsOf()).toBe(1);
      expect(await failure(createPost(db, admin, input('c-atomic-1')))).toMatchObject({
        code: 'slug_taken',
      });
      const bad = await failure(
        createPost(db, admin, input('c-atomic-2'), {
          expectedVersion: 0,
          blocks: [{ id: randomUUID(), type: 'nothing', minRole: 'public', data: {} }],
        }),
      );
      expect(bad).toBeInstanceOf(LayoutError);
      expect(
        await db
          .select()
          .from(posts)
          .where(eq(posts.slug, label('c-atomic-2'))),
      ).toHaveLength(0);
      // Only the layout of the first post exists.
      expect(await layoutsOf()).toBe(1);
    });

    it('needs a public SEO image, and existing categories and tags', async () => {
      const admin = await person('c-refs', on('admin'));
      const restricted = await makeImage('viewer', 'c-restricted');
      const open = await makeImage('public', 'c-open');
      expect(
        await failure(createPost(db, admin, input('c-img1', { seoImageId: restricted.id }))),
      ).toMatchObject({
        code: 'seo_image_not_public',
      });
      expect(
        await failure(createPost(db, admin, input('c-img2', { seoImageId: randomUUID() }))),
      ).toMatchObject({
        code: 'seo_image_not_public',
      });
      expect(
        (await createPost(db, admin, input('c-img3', { seoImageId: open.id }))).post.seoImageId,
      ).toBe(open.id);
      expect(
        await failure(createPost(db, admin, input('c-cat1', { categoryIds: [randomUUID()] }))),
      ).toMatchObject({
        code: 'invalid_category',
      });
      expect(
        await failure(createPost(db, admin, input('c-tag1', { tagIds: [randomUUID()] }))),
      ).toMatchObject({
        code: 'invalid_tag',
      });
    });

    it('refuses more than 3 categories and 10 tags', async () => {
      const admin = await person('c-caps', on('admin'));
      const ids = Array.from({ length: 11 }, () => randomUUID());
      expect(
        await failure(
          createPost(db, admin, input('c-many-cats', { categoryIds: ids.slice(0, 4) })),
        ),
      ).toBeInstanceOf(PostError);
      expect(
        await failure(createPost(db, admin, input('c-many-tags', { tagIds: ids }))),
      ).toMatchObject({
        code: 'too_many_tags',
      });
    });

    it('refuses someone who edits nothing', async () => {
      const viewer = await person('c-viewer');
      expect(await failure(createPost(db, viewer, input('c-viewer-post')))).toMatchObject({
        code: 'forbidden',
      });
    });
  });

  describe('updatePost', () => {
    async function fresh(name: string, extra: Record<string, unknown> = {}) {
      const admin = await person(`${name}-admin`, on('admin'));
      const saved = await createPost(db, admin, input(name, extra));
      return { admin, ...saved };
    }
    const next = (
      post: { slug: string; version: number },
      extra: Record<string, unknown> = {},
    ) => ({
      ...input(post.slug.replace(`-${suffix}`, '')),
      expectedVersion: post.version,
      ...extra,
    });

    it('saves the fields and the layout, bumps the version, and replaces the sets', async () => {
      const { admin, post, layout } = await fresh('u-save');
      const first = await makeCategory(admin, 'u-cat1');
      const second = await makeCategory(admin, 'u-cat2');
      const tag = await makeTag(admin, 'u-tag');
      const saved = await updatePost(
        db,
        admin,
        post.id,
        next(post, { title: 'Nouveau', categoryIds: [first.id], tagIds: [tag.id] }),
        {
          expectedVersion: layout.version,
          blocks: [
            { id: randomUUID(), type: 'markdown', minRole: 'public', data: { markdown: 'Texte' } },
          ],
        },
      );
      expect(saved.post).toMatchObject({ title: 'Nouveau', version: 2 });
      expect(saved.layout.blocks).toHaveLength(1);

      await updatePost(
        db,
        admin,
        post.id,
        next(saved.post, { categoryIds: [second.id], tagIds: [] }),
      );
      const editable = await getPostForEditing(db, admin, post.id);
      expect(editable!.categories.map((item) => item.id)).toEqual([second.id]);
      expect(editable!.tags).toEqual([]);
      expect(
        await db.select().from(postCategories).where(eq(postCategories.postId, post.id)),
      ).toHaveLength(1);
      expect(await db.select().from(postTags).where(eq(postTags.postId, post.id))).toHaveLength(0);
    });

    it('answers conflict for an old version, and changes nothing', async () => {
      const { admin, post } = await fresh('u-conflict');
      await updatePost(db, admin, post.id, next(post, { title: 'Premier' }));
      expect(
        await failure(updatePost(db, admin, post.id, next(post, { title: 'Second' }))),
      ).toMatchObject({
        code: 'conflict',
      });
      const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
      expect(row).toMatchObject({ title: 'Premier', version: 2 });
    });

    it('lets one of two simultaneous saves win and refuses the other', async () => {
      const { admin, post } = await fresh('u-race');
      const results = await Promise.all([
        failure(updatePost(db, admin, post.id, next(post, { title: 'A' }))),
        failure(updatePost(db, admin, post.id, next(post, { title: 'B' }))),
      ]);
      expect(results.filter((r) => r === null)).toHaveLength(1);
      expect(results.find((r) => r !== null)).toMatchObject({ code: 'conflict' });
    });

    it('answers not_found for an unknown post or an id that is not an id', async () => {
      const admin = await person('u-nf', on('admin'));
      const body = { ...input('u-nf'), expectedVersion: 1 };
      expect(await failure(updatePost(db, admin, randomUUID(), body))).toMatchObject({
        code: 'not_found',
      });
      expect(await failure(updatePost(db, admin, 'nope', body))).toMatchObject({
        code: 'not_found',
      });
    });

    it('needs manager to change the status or the dates, and not for the rest', async () => {
      const { admin, post } = await fresh('u-status');
      const scopeId = await makeScope('u-status-scope');
      await updatePost(db, admin, post.id, next(post, { scopeIds: [scopeId] }));
      const [current] = await db.select().from(posts).where(eq(posts.id, post.id));
      const editor = await person('u-status-editor', on('editor', scopeId));
      const base = {
        ...next({ slug: current!.slug, version: current!.version }, { scopeIds: [scopeId] }),
      };
      expect(
        await failure(
          updatePost(db, editor, post.id, {
            ...base,
            publicationStatus: 'published',
            publicationStartDate: start,
          }),
        ),
      ).toMatchObject({ code: 'forbidden', reason: 'insufficient_role' });
      expect(
        (await updatePost(db, editor, post.id, { ...base, title: 'Retitré' })).post.title,
      ).toBe('Retitré');
    });

    it('needs manager on both scopes to move a post, and a global manager to unscope it', async () => {
      const scopeA = await makeScope('u-move-a');
      const scopeB = await makeScope('u-move-b');
      const manager = await person('u-move-manager', on('manager', scopeA));
      const admin = await person('u-move-admin', on('admin'));
      const { post } = await createPost(db, admin, input('u-move', { scopeIds: [scopeA] }));
      const body = next(post, { scopeIds: [scopeB] });
      expect(await failure(updatePost(db, manager, post.id, body))).toMatchObject({
        code: 'forbidden',
        reason: 'out_of_scope',
      });
      expect(
        await failure(updatePost(db, manager, post.id, next(post, { scopeIds: [] }))),
      ).toMatchObject({
        code: 'forbidden',
      });
      expect((await updatePost(db, admin, post.id, body)).post.scopeIds).toEqual([scopeB]);
    });

    it('lets a scoped editor of one scope edit a post that has two', async () => {
      const scopeA = await makeScope('u-two-a');
      const scopeB = await makeScope('u-two-b');
      const admin = await person('u-two-admin', on('admin'));
      const editor = await person('u-two-editor', on('editor', scopeA));
      const { post } = await createPost(db, admin, input('u-two', { scopeIds: [scopeA, scopeB] }));
      const body = next(post, { scopeIds: [scopeA, scopeB], title: 'Deux périmètres' });
      expect((await updatePost(db, editor, post.id, body)).post.title).toBe('Deux périmètres');
      const stored = await db.select().from(postScopes).where(eq(postScopes.postId, post.id));
      expect(stored).toHaveLength(2);
    });

    it('keeps the scope a scoped manager does not hold, and refuses to add or remove it', async () => {
      const scopeA = await makeScope('u-keep-a');
      const scopeB = await makeScope('u-keep-b');
      const scopeC = await makeScope('u-keep-c');
      const admin = await person('u-keep-admin', on('admin'));
      const manager = await person('u-keep-manager', on('manager', scopeA), on('manager', scopeC));
      const { post } = await createPost(db, admin, input('u-keep', { scopeIds: [scopeA, scopeB] }));

      // The scope B stays as it is: saving with the same scopes is allowed.
      const saved = await updatePost(
        db,
        manager,
        post.id,
        next(post, { scopeIds: [scopeA, scopeB], title: 'Gardé' }),
      );
      expect(saved.post.title).toBe('Gardé');
      const current = (await getPostForEditing(db, admin, post.id))!.post;
      expect([...current.scopeIds].sort()).toEqual([scopeA, scopeB].sort());

      // Removing the scope the manager does not hold is refused.
      expect(
        await failure(updatePost(db, manager, post.id, next(current, { scopeIds: [scopeA] }))),
      ).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      // So is adding a scope they do not hold, as is removing the last one they hold.
      const other = await makeScope('u-keep-d');
      expect(
        await failure(
          updatePost(db, manager, post.id, next(current, { scopeIds: [scopeA, scopeB, other] })),
        ),
      ).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });

      // Adding and removing a scope they hold works, and B is still there.
      const moved = await updatePost(
        db,
        manager,
        post.id,
        next(current, { scopeIds: [scopeB, scopeC] }),
      );
      expect([...moved.post.scopeIds].sort()).toEqual([scopeB, scopeC].sort());
      const stored = await db.select().from(postScopes).where(eq(postScopes.postId, post.id));
      expect(stored.map((row) => row.scopeId).sort()).toEqual([scopeB, scopeC].sort());
    });

    it('needs a global manager to end with no scope', async () => {
      const scopeA = await makeScope('u-none-a');
      const admin = await person('u-none-admin', on('admin'));
      const manager = await person('u-none-manager', on('manager', scopeA));
      const { post } = await createPost(db, admin, input('u-none', { scopeIds: [scopeA] }));
      expect(
        await failure(updatePost(db, manager, post.id, next(post, { scopeIds: [] }))),
      ).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      const cleared = await updatePost(db, admin, post.id, next(post, { scopeIds: [] }));
      expect(cleared.post.scopeIds).toEqual([]);
      expect(await db.select().from(postScopes).where(eq(postScopes.postId, post.id))).toHaveLength(
        0,
      );
    });

    it('does not let an editor open up or restrict a post above their rank', async () => {
      const admin = await person('u-role-admin', on('admin'));
      const editor = await person('u-role-editor', on('editor'));
      const { post } = await createPost(db, admin, input('u-role', { minRole: 'manager' }));
      expect(
        await failure(updatePost(db, editor, post.id, next(post, { minRole: 'public' }))),
      ).toMatchObject({
        code: 'forbidden',
        reason: 'above_own_rank',
      });
      // Leaving the role alone is allowed.
      expect(
        (await updatePost(db, editor, post.id, next(post, { minRole: 'manager', title: 'Ok' })))
          .post.title,
      ).toBe('Ok');
      const open = await createPost(db, admin, input('u-role-open'));
      expect(
        await failure(updatePost(db, editor, open.post.id, next(open.post, { minRole: 'admin' }))),
      ).toMatchObject({
        reason: 'above_own_rank',
      });
    });

    it('refuses a person who cannot edit the post', async () => {
      const { post } = await fresh('u-forbidden');
      const other = await person('u-other', on('editor', await makeScope('u-other-scope')));
      expect(await failure(updatePost(db, other, post.id, next(post)))).toMatchObject({
        code: 'forbidden',
      });
    });

    it('refuses a taken slug and a non public SEO image, and changes nothing', async () => {
      const { admin, post } = await fresh('u-slug');
      const other = await createPost(db, admin, input('u-slug-other'));
      expect(
        await failure(updatePost(db, admin, post.id, next(post, { slug: other.post.slug }))),
      ).toMatchObject({
        code: 'slug_taken',
      });
      const restricted = await makeImage('viewer', 'u-restricted');
      expect(
        await failure(updatePost(db, admin, post.id, next(post, { seoImageId: restricted.id }))),
      ).toMatchObject({
        code: 'seo_image_not_public',
      });
      expect((await db.select().from(posts).where(eq(posts.id, post.id)))[0]!.version).toBe(1);
    });

    it('refuses a SEO image that shares no scope with the post, and accepts one that does or that has none', async () => {
      const admin = await person('img-admin', on('admin'));
      const scopeA = await makeScope('o-seo-a');
      const scopeB = await makeScope('o-seo-b');
      const inA = await makeImage('public', 'o-in-a', scopeA);
      const inB = await makeImage('public', 'o-in-b', scopeB);
      const unscoped = await makeImage('public', 'o-unscoped');

      // Creating.
      expect(
        await failure(
          createPost(db, admin, input('o-other', { scopeIds: [scopeA], seoImageId: inB.id })),
        ),
      ).toMatchObject({ code: 'seo_image_out_of_scope' });
      expect(
        await failure(createPost(db, admin, input('o-none', { seoImageId: inA.id }))),
      ).toMatchObject({ code: 'seo_image_out_of_scope' });
      const same = await createPost(
        db,
        admin,
        input('o-same', { scopeIds: [scopeA], seoImageId: inA.id }),
      );
      expect(same.post.seoImageId).toBe(inA.id);
      await createPost(db, admin, input('o-free', { scopeIds: [scopeA], seoImageId: unscoped.id }));
      await createPost(db, admin, input('o-global', { seoImageId: unscoped.id }));
      const multi = await createPost(
        db,
        admin,
        input('o-multi', { scopeIds: [scopeA, scopeB], seoImageId: inB.id }),
      );

      // Updating the image.
      const keep = { scopeIds: [scopeA], seoImageId: inA.id };
      expect(
        await failure(
          updatePost(db, admin, same.post.id, next(same.post, { ...keep, seoImageId: inB.id })),
        ),
      ).toMatchObject({ code: 'seo_image_out_of_scope' });
      expect(
        (
          await updatePost(
            db,
            admin,
            same.post.id,
            next(same.post, { ...keep, seoImageId: unscoped.id }),
          )
        ).post.seoImageId,
      ).toBe(unscoped.id);

      // Changing the scopes so the existing image no longer fits.
      expect(
        await failure(
          updatePost(
            db,
            admin,
            multi.post.id,
            next(multi.post, { scopeIds: [scopeA], seoImageId: inB.id }),
          ),
        ),
      ).toMatchObject({ code: 'seo_image_out_of_scope' });
      expect((await db.select().from(posts).where(eq(posts.id, multi.post.id)))[0]!.version).toBe(
        1,
      );
    });

    it('does not roll the layout back on a failed save, nor save it on a refused post', async () => {
      const { admin, post, layout } = await fresh('u-layout');
      const bad = await failure(
        updatePost(db, admin, post.id, next(post, { title: 'Perdu' }), {
          expectedVersion: layout.version,
          blocks: [{ id: randomUUID(), type: 'nothing', minRole: 'public', data: {} }],
        }),
      );
      expect(bad).toBeInstanceOf(LayoutError);
      const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
      expect(row).toMatchObject({ title: `Titre u-layout`, version: 1 });
      expect(
        await db.select().from(layoutBlocks).where(eq(layoutBlocks.layoutId, post.layoutId)),
      ).toHaveLength(0);
    });
  });

  describe('deletePost', () => {
    it('deletes the post, its layout and its links, and lets menu items keep a broken link', async () => {
      const admin = await person('d-admin', on('admin'));
      const category = await makeCategory(admin, 'd-cat');
      const { post } = await createPost(db, admin, input('d-all', { categoryIds: [category.id] }), {
        expectedVersion: 0,
        blocks: [
          { id: randomUUID(), type: 'markdown', minRole: 'public', data: { markdown: 'x' } },
        ],
      });
      // The menus are shared with the menus tests, which empty them: wait for them to be free.
      const unlock = await lockMenus(db);
      try {
        const [menu] = await db.select().from(menus).where(eq(menus.key, 'main'));
        const [item] = await db
          .insert(menuItems)
          .values({
            menuId: menu!.id,
            label: label('d-item'),
            targetType: 'post',
            postId: post.id,
            position: 0,
          })
          .returning();

        await deletePost(db, admin, post.id);

        expect(await db.select().from(posts).where(eq(posts.id, post.id))).toHaveLength(0);
        expect(await db.select().from(layouts).where(eq(layouts.id, post.layoutId))).toHaveLength(
          0,
        );
        expect(
          await db.select().from(postCategories).where(eq(postCategories.postId, post.id)),
        ).toHaveLength(0);
        const [kept] = await db.select().from(menuItems).where(eq(menuItems.id, item!.id));
        expect(kept!.postId).toBeNull();
      } finally {
        await db.delete(menuItems).where(like(menuItems.label, `%-${suffix}`));
        await unlock();
      }
    });

    it('lets a manager of the scope delete, and an editor only their own draft', async () => {
      const scopeId = await makeScope('d-scope');
      const admin = await person('d-admin2', on('admin'));
      const manager = await person('d-manager', on('manager', scopeId));
      const editor = await person('d-editor', on('editor', scopeId));
      const theirs = await createPost(db, editor, input('d-own', { scopeIds: [scopeId] }));
      const others = await createPost(db, admin, input('d-others', { scopeIds: [scopeId] }));
      const published = await createPost(
        db,
        admin,
        input('d-pub', {
          scopeIds: [scopeId],
          publicationStatus: 'published',
          publicationStartDate: start,
        }),
      );

      expect(await failure(deletePost(db, editor, others.post.id))).toMatchObject({
        code: 'forbidden',
      });
      expect(await failure(deletePost(db, editor, published.post.id))).toMatchObject({
        code: 'forbidden',
      });
      await deletePost(db, editor, theirs.post.id);
      await deletePost(db, manager, others.post.id);
      await deletePost(db, manager, published.post.id);
      expect(
        await db
          .select()
          .from(posts)
          .where(inArray(posts.id, [theirs.post.id, others.post.id, published.post.id])),
      ).toHaveLength(0);
    });

    it('answers not_found for an unknown post, and forbidden for an out of scope manager', async () => {
      const admin = await person('d-nf', on('admin'));
      expect(await failure(deletePost(db, admin, randomUUID()))).toMatchObject({
        code: 'not_found',
      });
      expect(await failure(deletePost(db, admin, 'nope'))).toMatchObject({ code: 'not_found' });
      const { post } = await createPost(db, admin, input('d-oos'));
      const scoped = await person('d-oos-manager', on('manager', await makeScope('d-oos-scope')));
      expect(await failure(deletePost(db, scoped, post.id))).toMatchObject({ code: 'forbidden' });
    });
  });

  describe('categories and tags', () => {
    it('lets a global manager create, rename and delete, and refuses everyone else', async () => {
      const manager = await person('t-manager', on('manager'));
      const editor = await person('t-editor', on('editor'));
      const scoped = await person('t-scoped', on('manager', await makeScope('t-scope')));

      const category = await createCategory(db, manager, {
        slug: label('t-news'),
        label: `Actualités ${suffix}`,
      });
      expect(category).toMatchObject({ slug: label('t-news') });
      const renamed = await updateCategory(db, manager, category.id, {
        slug: label('t-news'),
        label: `Infos ${suffix}`,
      });
      expect(renamed.label).toBe(`Infos ${suffix}`);
      for (const actor of [editor, scoped]) {
        expect(
          await failure(createTag(db, actor, { slug: label('t-no'), label: 'x' })),
        ).toMatchObject({ code: 'forbidden' });
        expect(
          await failure(
            updateCategory(db, actor, category.id, { slug: label('t-no'), label: 'x' }),
          ),
        ).toMatchObject({ code: 'forbidden' });
        expect(await failure(deleteCategory(db, actor, category.id))).toMatchObject({
          code: 'forbidden',
        });
      }
      await deleteCategory(db, manager, category.id);
      expect(await failure(deleteCategory(db, manager, category.id))).toMatchObject({
        code: 'not_found',
      });
    });

    it('refuses a slug or a label that is taken, whatever its case, and a bad slug', async () => {
      const manager = await person('t-dup', on('manager'));
      await createTag(db, manager, { slug: label('t-a'), label: `Tournoi ${suffix}` });
      expect(
        await failure(createTag(db, manager, { slug: label('t-a'), label: 'Autre' })),
      ).toMatchObject({ code: 'slug_taken' });
      expect(
        await failure(createTag(db, manager, { slug: label('t-b'), label: `TOURNOI ${suffix}` })),
      ).toMatchObject({ code: 'label_taken' });
      expect(
        await failure(createTag(db, manager, { slug: 'Pas Valide', label: 'x' })),
      ).toBeDefined();
      // A category and a tag may share a slug or a label.
      expect(
        await createCategory(db, manager, { slug: label('t-a'), label: `Tournoi ${suffix}` }),
      ).toBeDefined();
      const other = await createTag(db, manager, { slug: label('t-c'), label: `Autre ${suffix}` });
      expect(
        await failure(
          updateTag(db, manager, other.id, { slug: label('t-a'), label: `Autre ${suffix}` }),
        ),
      ).toMatchObject({ code: 'slug_taken' });
      expect(
        await failure(updateTag(db, manager, randomUUID(), { slug: label('t-d'), label: 'd' })),
      ).toMatchObject({ code: 'not_found' });
    });

    it('refuses to delete a category that posts use, and counts them', async () => {
      const manager = await person('t-used', on('manager'));
      const category = await makeCategory(manager, 't-used-cat');
      await createPost(db, manager, input('t-used-1', { categoryIds: [category.id] }));
      await createPost(db, manager, input('t-used-2', { categoryIds: [category.id] }));
      const error = await failure(deleteCategory(db, manager, category.id));
      expect(error).toBeInstanceOf(TaxonomyError);
      expect(error).toMatchObject({ code: 'in_use', postCount: 2 });
      expect(await db.select().from(categories).where(eq(categories.id, category.id))).toHaveLength(
        1,
      );
    });

    it('deletes a tag, removes it from the posts and says how many', async () => {
      const manager = await person('t-tag', on('manager'));
      const tag = await makeTag(manager, 't-tag-used');
      const { post } = await createPost(db, manager, input('t-tagged', { tagIds: [tag.id] }));
      expect(await deleteTag(db, manager, tag.id)).toEqual({ removedFromPosts: 1 });
      expect(await db.select().from(postTags).where(eq(postTags.postId, post.id))).toHaveLength(0);
      expect(await db.select().from(posts).where(eq(posts.id, post.id))).toHaveLength(1);
    });
  });

  describe('what a post holds back', () => {
    it('keeps the scope of a post from being deleted, and counts the post', async () => {
      const admin = await person('s-admin', on('admin'));
      // `deleteScope` reads the assignments of the actor from the database.
      await db.insert(roleAssignments).values({ userId: admin.userId, role: 'admin' });
      const scopeId = await makeScope('s-used');
      await createPost(db, admin, input('s-post', { scopeIds: [scopeId] }));
      const error = await failure(deleteScope(db, admin.userId, scopeId));
      expect(error).toMatchObject({ code: 'scope_in_use', blockers: { posts: 1 } });
      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
    });
  });
});
