import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import { createMemoryStorage } from '../media/memory-storage.server';
import type { PublicationStatus } from '../pages/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { PostError } from './errors';
import {
  getNewPostChoices,
  getPostForEditing,
  getPostForViewer,
  getTaxonomyEntry,
  listCategories,
  listFeedPosts,
  listPostsForAdmin,
  listPublicPosts,
  listSitemapEntries,
  listTags,
} from './queries.server';

const {
  categories,
  images,
  layoutBlocks,
  layouts,
  pages,
  postCategories,
  posts,
  postScopes,
  postTags,
  scopes,
  tags,
  user,
} = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('posts module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  const storage = createMemoryStorage();
  const layoutIds: string[] = [];
  const pageIds: string[] = [];

  afterAll(async () => {
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        await db.delete(posts).where(like(posts.slug, `%-${suffix}`));
        await db.delete(pages).where(inArray(pages.id, pageIds));
        await db.delete(layouts).where(inArray(layouts.id, layoutIds));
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
  const person = (name: string, ...assignments: Assignment[]): Actor => ({
    userId: label(name),
    assignments,
  });
  const admin = person('admin', on('admin'));
  const viewer = person('viewer');

  async function makeScope(name: string): Promise<string> {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: `Label ${label(name)}` })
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

  async function makeCategory(name: string, labelText = `Catégorie ${name} ${suffix}`) {
    const [row] = await db
      .insert(categories)
      .values({ slug: label(name), label: labelText })
      .returning();
    return row!;
  }

  async function makeTag(name: string, labelText = `Étiquette ${name} ${suffix}`) {
    const [row] = await db
      .insert(tags)
      .values({ slug: label(name), label: labelText })
      .returning();
    return row!;
  }

  type PostSeed = {
    slug: string;
    title?: string;
    excerpt?: string;
    status?: PublicationStatus;
    start?: Date | null;
    end?: Date | null;
    scopeIds?: string[];
    minRole?: Role;
    seoTitle?: string;
    seoDescription?: string;
    seoImageId?: string;
    createdBy?: string | null;
    categoryIds?: string[];
    tagIds?: string[];
    blocks?: { minRole: Role; markdown: string }[];
  };

  const now = new Date('2026-06-15T12:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  /** A post, stored directly. It is published and started yesterday unless said otherwise. */
  async function makePost(seed: PostSeed) {
    const [layout] = await db.insert(layouts).values({ contentType: 'post' }).returning();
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
    const status = seed.status ?? 'published';
    const [post] = await db
      .insert(posts)
      .values({
        layoutId: layout!.id,
        slug: label(seed.slug),
        title: seed.title ?? seed.slug,
        excerpt: seed.excerpt ?? null,
        publicationStatus: status,
        publicationStartDate: seed.start === undefined ? daysAgo(1) : seed.start,
        publicationEndDate: seed.end ?? null,
        minRole: seed.minRole ?? 'public',
        seoTitle: seed.seoTitle,
        seoDescription: seed.seoDescription,
        seoImageId: seed.seoImageId,
        createdBy: seed.createdBy ?? null,
      })
      .returning();
    if (seed.scopeIds?.length) {
      await db
        .insert(postScopes)
        .values(seed.scopeIds.map((scopeId) => ({ postId: post!.id, scopeId })));
    }
    if (seed.categoryIds?.length) {
      await db
        .insert(postCategories)
        .values(seed.categoryIds.map((categoryId) => ({ postId: post!.id, categoryId })));
    }
    if (seed.tagIds?.length) {
      await db.insert(postTags).values(seed.tagIds.map((tagId) => ({ postId: post!.id, tagId })));
    }
    return post!;
  }

  const slugsOf = (feed: { posts: { slug: string }[] }) => feed.posts.map((post) => post.slug);

  describe('listPublicPosts', () => {
    it('lists the newest first, and leaves out what a visitor may not read', async () => {
      const category = await makeCategory('vis');
      const c = [category.id];
      const old = await makePost({ slug: 'vis-old', start: daysAgo(10), categoryIds: c });
      const recent = await makePost({ slug: 'vis-recent', start: daysAgo(2), categoryIds: c });
      await makePost({ slug: 'vis-draft', status: 'draft', start: null, categoryIds: c });
      await makePost({ slug: 'vis-withdrawn', status: 'withdrawn', categoryIds: c });
      await makePost({
        slug: 'vis-scheduled',
        start: new Date(now.getTime() + 86_400_000),
        categoryIds: c,
      });
      await makePost({ slug: 'vis-expired', start: daysAgo(9), end: daysAgo(1), categoryIds: c });
      await makePost({ slug: 'vis-viewer', minRole: 'viewer', categoryIds: c });

      const feed = await listPublicPosts(db, storage, null, now, { categorySlug: category.slug });
      expect(slugsOf(feed)).toEqual([recent.slug, old.slug]);
      expect(feed.total).toBe(2);
    });

    it('shows a restricted post to the readers who reach it, on its scope', async () => {
      const category = await makeCategory('reach');
      const scopeA = await makeScope('reach-a');
      const scopeB = await makeScope('reach-b');
      const c = [category.id];
      const open = await makePost({ slug: 'reach-open', start: daysAgo(6), categoryIds: c });
      const forViewer = await makePost({
        slug: 'reach-viewer',
        start: daysAgo(5),
        minRole: 'viewer',
        categoryIds: c,
      });
      const memberA = await makePost({
        slug: 'reach-member-a',
        start: daysAgo(4),
        minRole: 'member',
        scopeIds: [scopeA],
        categoryIds: c,
      });
      const memberB = await makePost({
        slug: 'reach-member-b',
        start: daysAgo(3),
        minRole: 'member',
        scopeIds: [scopeB],
        categoryIds: c,
      });
      const memberNone = await makePost({
        slug: 'reach-member-none',
        start: daysAgo(2),
        minRole: 'member',
        categoryIds: c,
      });
      const managers = await makePost({
        slug: 'reach-manager',
        start: daysAgo(1),
        minRole: 'manager',
        scopeIds: [scopeB],
        categoryIds: c,
      });

      const list = async (actor: Actor | null) =>
        slugsOf(await listPublicPosts(db, storage, actor, now, { categorySlug: category.slug }));

      expect(await list(null)).toEqual([open.slug]);
      expect(await list(viewer)).toEqual([forViewer.slug, open.slug]);
      expect(await list(person('member-a', on('member', scopeA)))).toEqual([
        memberA.slug,
        forViewer.slug,
        open.slug,
      ]);
      expect(await list(person('global-member', on('member')))).toEqual([
        memberNone.slug,
        memberB.slug,
        memberA.slug,
        forViewer.slug,
        open.slug,
      ]);
      expect(await list(person('manager-b', on('manager', scopeB)))).toEqual([
        managers.slug,
        memberB.slug,
        forViewer.slug,
        open.slug,
      ]);
      expect(await list(admin)).toHaveLength(6);
    });

    it('shows a post with several scopes once, to a reader who reaches any of them', async () => {
      const category = await makeCategory('multi-feed');
      const scopeA = await makeScope('multi-feed-a');
      const scopeB = await makeScope('multi-feed-b');
      const scopeC = await makeScope('multi-feed-c');
      const shared = await makePost({
        slug: 'multi-feed',
        minRole: 'member',
        scopeIds: [scopeA, scopeB],
        categoryIds: [category.id],
      });
      const list = async (actor: Actor | null) => {
        const feed = await listPublicPosts(db, storage, actor, now, {
          categorySlug: category.slug,
        });
        return { slugs: slugsOf(feed), total: feed.total };
      };

      expect(await list(person('multi-a', on('member', scopeA)))).toEqual({
        slugs: [shared.slug],
        total: 1,
      });
      expect(await list(person('multi-b', on('member', scopeB)))).toEqual({
        slugs: [shared.slug],
        total: 1,
      });
      // A reader of both scopes gets one row, not one per scope.
      expect(await list(person('multi-ab', on('member', scopeA), on('member', scopeB)))).toEqual({
        slugs: [shared.slug],
        total: 1,
      });
      expect((await list(person('multi-c', on('member', scopeC)))).slugs).toEqual([]);
      expect((await list(viewer)).slugs).toEqual([]);
    });

    it('filters by a category and a tag, both of which must match', async () => {
      const news = await makeCategory('f-news');
      const results = await makeCategory('f-results');
      const u13 = await makeTag('f-u13');
      const u15 = await makeTag('f-u15');
      const both = await makePost({
        slug: 'f-both',
        start: daysAgo(1),
        categoryIds: [news.id, results.id],
        tagIds: [u13.id],
      });
      const newsOnly = await makePost({
        slug: 'f-news',
        start: daysAgo(2),
        categoryIds: [news.id],
      });
      const tagOnly = await makePost({
        slug: 'f-tag',
        start: daysAgo(3),
        tagIds: [u13.id, u15.id],
      });

      const feed = (options: { categorySlug?: string; tagSlug?: string }) =>
        listPublicPosts(db, storage, null, now, options);

      expect(slugsOf(await feed({ categorySlug: news.slug }))).toEqual([both.slug, newsOnly.slug]);
      // A post with several categories shows up under each of them.
      expect(slugsOf(await feed({ categorySlug: results.slug }))).toEqual([both.slug]);
      expect(slugsOf(await feed({ tagSlug: u13.slug }))).toEqual([both.slug, tagOnly.slug]);
      expect(slugsOf(await feed({ categorySlug: news.slug, tagSlug: u13.slug }))).toEqual([
        both.slug,
      ]);
      expect(slugsOf(await feed({ categorySlug: results.slug, tagSlug: u15.slug }))).toEqual([]);

      const filtered = await feed({ categorySlug: news.slug });
      expect(filtered.category).toMatchObject({ slug: news.slug });
      expect(filtered.tag).toBeNull();
      expect(filtered.total).toBe(2);
      expect(filtered.posts[0]!.categories.map((item) => item.slug)).toEqual(
        [news, results].sort((a, b) => a.label.localeCompare(b.label)).map((item) => item.slug),
      );
    });

    it('marks a filter that names nothing, and gives no posts', async () => {
      const unknownCategory = await listPublicPosts(db, storage, null, now, {
        categorySlug: label('nothing'),
      });
      expect(unknownCategory).toMatchObject({ filterUnknown: true, total: 0, posts: [] });
      const unknownTag = await listPublicPosts(db, storage, null, now, {
        tagSlug: label('nothing'),
      });
      expect(unknownTag.filterUnknown).toBe(true);
    });

    it('pages the feed, and bounds a page that does not exist', async () => {
      const category = await makeCategory('page');
      for (let i = 0; i < 12; i++) {
        await makePost({ slug: `page-${i}`, start: daysAgo(i + 1), categoryIds: [category.id] });
      }
      const at = (page?: number) =>
        listPublicPosts(db, storage, null, now, { categorySlug: category.slug, page });

      const first = await at();
      expect(first).toMatchObject({ total: 12, page: 1, pageSize: 10 });
      expect(first.posts).toHaveLength(10);
      const second = await at(2);
      expect(second.page).toBe(2);
      expect(second.posts).toHaveLength(2);
      expect(slugsOf(second)).toEqual([label('page-10'), label('page-11')]);
      // A page after the last is the last one; anything that is not a positive integer is the first.
      expect((await at(99)).page).toBe(2);
      expect((await at(0)).page).toBe(1);
      expect((await at(-3)).page).toBe(1);
      expect((await at(1.5)).page).toBe(1);
      expect((await at(Number.NaN)).page).toBe(1);
    });

    it('uses the excerpt, else a preview of the first public text, never a restricted block', async () => {
      const category = await makeCategory('sum');
      const c = [category.id];
      await makePost({
        slug: 'sum-stored',
        start: daysAgo(1),
        excerpt: 'Mon extrait',
        categoryIds: c,
        blocks: [{ minRole: 'public', markdown: 'Texte du layout' }],
      });
      await makePost({
        slug: 'sum-derived',
        start: daysAgo(2),
        categoryIds: c,
        blocks: [
          { minRole: 'member', markdown: 'Texte réservé' },
          { minRole: 'public', markdown: '# Titre\n\nTexte **public**' },
        ],
      });
      await makePost({
        slug: 'sum-none',
        start: daysAgo(3),
        categoryIds: c,
        blocks: [{ minRole: 'viewer', markdown: 'Texte réservé' }],
      });

      const feed = await listPublicPosts(db, storage, admin, now, { categorySlug: category.slug });
      const summary = (slug: string) =>
        feed.posts.find((post) => post.slug === label(slug))?.summary;
      expect(summary('sum-stored')).toBe('Mon extrait');
      expect(summary('sum-derived')).toBe('Titre Texte public');
      // The same preview for everyone: an admin does not get the restricted text either.
      expect(summary('sum-none')).toBeNull();
    });

    it('gives the 800 variant of a public SEO image, and never a restricted one', async () => {
      const category = await makeCategory('img');
      const publicImage = await makeImage('public', 'img-public');
      const restricted = await makeImage('viewer', 'img-restricted');
      await makePost({
        slug: 'img-with',
        start: daysAgo(1),
        seoImageId: publicImage.id,
        categoryIds: [category.id],
      });
      await makePost({
        slug: 'img-restricted',
        start: daysAgo(2),
        seoImageId: restricted.id,
        categoryIds: [category.id],
      });

      const feed = await listPublicPosts(db, storage, null, now, { categorySlug: category.slug });
      const withImage = feed.posts.find((post) => post.slug === label('img-with'))!;
      expect(withImage.imageUrl).toContain(publicImage.id);
      expect(withImage.imageUrl).toContain('800');
      expect(withImage.imageAlt).toBe('Alt img-public');
      expect(feed.posts.find((post) => post.slug === label('img-restricted'))).toMatchObject({
        imageUrl: null,
        imageAlt: null,
      });
    });

    it('offers only the categories and tags that have a post the viewer may see', async () => {
      const shown = await makeCategory('c-shown');
      const hidden = await makeCategory('c-hidden');
      const unused = await makeCategory('c-unused');
      const shownTag = await makeTag('c-shown');
      const hiddenTag = await makeTag('c-hidden');
      await makePost({ slug: 'c-open', categoryIds: [shown.id], tagIds: [shownTag.id] });
      await makePost({
        slug: 'c-draft',
        status: 'draft',
        start: null,
        categoryIds: [hidden.id],
        tagIds: [hiddenTag.id],
      });
      await makePost({ slug: 'c-viewer', minRole: 'viewer', categoryIds: [hidden.id] });

      const forVisitor = await listPublicPosts(db, storage, null, now);
      const slugs = (items: { slug: string }[]) => items.map((item) => item.slug);
      expect(slugs(forVisitor.categoryChoices)).toContain(shown.slug);
      expect(slugs(forVisitor.categoryChoices)).not.toContain(hidden.slug);
      expect(slugs(forVisitor.categoryChoices)).not.toContain(unused.slug);
      expect(slugs(forVisitor.tagChoices)).toContain(shownTag.slug);
      expect(slugs(forVisitor.tagChoices)).not.toContain(hiddenTag.slug);

      // A viewer sees the category of the post restricted to viewers, but not of the draft.
      const forViewer = await listPublicPosts(db, storage, viewer, now);
      expect(slugs(forViewer.categoryChoices)).toContain(hidden.slug);
      expect(slugs(forViewer.tagChoices)).not.toContain(hiddenTag.slug);
    });
  });

  describe('getPostForViewer', () => {
    it('answers not_found for a slug that does not exist', async () => {
      expect(await getPostForViewer(db, storage, null, label('nothing'), now)).toEqual({
        kind: 'not_found',
      });
    });

    it('reads a public post, whatever the case of the slug, with its categories and tags', async () => {
      const category = await makeCategory('read');
      const tag = await makeTag('read');
      await makePost({
        slug: 'read-public',
        title: 'Un communiqué',
        start: daysAgo(1),
        categoryIds: [category.id],
        tagIds: [tag.id],
        blocks: [{ minRole: 'public', markdown: 'Bonjour' }],
      });
      const view = await getPostForViewer(
        db,
        storage,
        null,
        label('read-public').toUpperCase(),
        now,
      );
      expect(view.kind).toBe('post');
      if (view.kind !== 'post') return;
      expect(view.post).toMatchObject({ title: 'Un communiqué', publicationStatus: 'published' });
      expect(view.post.publishedAt).toEqual(daysAgo(1));
      expect(view.post.categories.map((item) => item.slug)).toEqual([category.slug]);
      expect(view.post.tags.map((item) => item.slug)).toEqual([tag.slug]);
      expect(view.blocks).toHaveLength(1);
      expect(view).toMatchObject({ unpublished: false, canEdit: false, restricted: false });
    });

    it('answers not_found for a draft, withdrawn, scheduled or expired post, and shows it to its editor', async () => {
      const scopeId = await makeScope('draft');
      const editor = person('editor-draft', on('editor', scopeId));
      const otherEditor = person('editor-other', on('editor', await makeScope('draft-other')));
      const cases: [string, PostSeed][] = [
        ['v-draft', { slug: 'v-draft', status: 'draft', start: null }],
        ['v-withdrawn', { slug: 'v-withdrawn', status: 'withdrawn' }],
        ['v-scheduled', { slug: 'v-scheduled', start: new Date(now.getTime() + 86_400_000) }],
        ['v-expired', { slug: 'v-expired', start: daysAgo(9), end: daysAgo(1) }],
      ];
      for (const [slug, seed] of cases) {
        await makePost({ ...seed, scopeIds: [scopeId] });
        const slugOf = label(slug);
        expect(await getPostForViewer(db, storage, null, slugOf, now)).toEqual({
          kind: 'not_found',
        });
        expect(await getPostForViewer(db, storage, viewer, slugOf, now)).toEqual({
          kind: 'not_found',
        });
        expect(await getPostForViewer(db, storage, otherEditor, slugOf, now)).toEqual({
          kind: 'not_found',
        });
        const seen = await getPostForViewer(db, storage, editor, slugOf, now);
        expect(seen).toMatchObject({
          kind: 'post',
          unpublished: true,
          canEdit: true,
          restricted: true,
        });
      }
    });

    it('asks a visitor to sign in, and refuses a viewer whose rank is too low', async () => {
      await makePost({ slug: 'v-member', minRole: 'member' });
      const slug = label('v-member');
      expect(await getPostForViewer(db, storage, null, slug, now)).toEqual({
        kind: 'login_required',
      });
      expect(await getPostForViewer(db, storage, viewer, slug, now)).toEqual({ kind: 'forbidden' });
      const view = await getPostForViewer(db, storage, person('member', on('member')), slug, now);
      expect(view).toMatchObject({ kind: 'post', restricted: true });
    });

    it('counts a scoped role on the scope of the post only', async () => {
      const scopeA = await makeScope('v-a');
      const scopeB = await makeScope('v-b');
      await makePost({ slug: 'v-scoped', minRole: 'member', scopeIds: [scopeA] });
      const slug = label('v-scoped');
      expect(
        (await getPostForViewer(db, storage, person('m-a', on('member', scopeA)), slug, now)).kind,
      ).toBe('post');
      expect(
        (await getPostForViewer(db, storage, person('m-b', on('member', scopeB)), slug, now)).kind,
      ).toBe('forbidden');
    });

    it('lets a reader of any scope of the post view it', async () => {
      const scopeA = await makeScope('v-multi-a');
      const scopeB = await makeScope('v-multi-b');
      const scopeC = await makeScope('v-multi-c');
      await makePost({ slug: 'v-multi', minRole: 'member', scopeIds: [scopeA, scopeB] });
      const slug = label('v-multi');
      const kindFor = async (actor: Actor) =>
        (await getPostForViewer(db, storage, actor, slug, now)).kind;
      expect(await kindFor(person('vm-a', on('member', scopeA)))).toBe('post');
      expect(await kindFor(person('vm-b', on('member', scopeB)))).toBe('post');
      expect(await kindFor(person('vm-c', on('member', scopeC)))).toBe('forbidden');
    });

    it('sends only the blocks the viewer may see', async () => {
      await makePost({
        slug: 'v-blocks',
        blocks: [
          { minRole: 'public', markdown: 'Pour tous' },
          { minRole: 'member', markdown: 'Pour les membres' },
        ],
      });
      const slug = label('v-blocks');
      const visitor = await getPostForViewer(db, storage, null, slug, now);
      const member = await getPostForViewer(
        db,
        storage,
        person('block-member', on('member')),
        slug,
        now,
      );
      expect(visitor.kind === 'post' && visitor.blocks.length).toBe(1);
      expect(member.kind === 'post' && member.blocks.length).toBe(2);
      expect(JSON.stringify(visitor)).not.toContain('Pour les membres');
    });

    it('builds the SEO tags: the SEO title, else the title; the description, else the summary', async () => {
      const publicImage = await makeImage('public', 'seo-public');
      const restricted = await makeImage('viewer', 'seo-restricted');
      await makePost({
        slug: 'seo-full',
        title: 'Titre',
        seoTitle: 'Titre SEO',
        seoDescription: 'Description SEO',
        seoImageId: publicImage.id,
      });
      await makePost({
        slug: 'seo-fallback',
        title: 'Titre seul',
        seoImageId: restricted.id,
        blocks: [{ minRole: 'public', markdown: 'Le début du texte' }],
      });
      const full = await getPostForViewer(db, storage, null, label('seo-full'), now);
      const fallback = await getPostForViewer(db, storage, null, label('seo-fallback'), now);
      expect(full.kind === 'post' && full.seo).toMatchObject({
        title: 'Titre SEO',
        description: 'Description SEO',
      });
      expect(full.kind === 'post' && full.seo.imageUrl).toContain('1600');
      expect(fallback.kind === 'post' && fallback.seo).toEqual({
        title: 'Titre seul',
        description: 'Le début du texte',
        imageUrl: null,
      });
    });
  });

  describe('listPostsForAdmin', () => {
    it('lists the posts of the scopes the actor can edit, with scope labels and flags', async () => {
      const scopeA = await makeScope('adm-a');
      const scopeB = await makeScope('adm-b');
      const category = await makeCategory('adm');
      const mine = await makePost({
        slug: 'adm-mine',
        scopeIds: [scopeA],
        categoryIds: [category.id],
      });
      const theirs = await makePost({ slug: 'adm-theirs', scopeIds: [scopeB] });
      const none = await makePost({ slug: 'adm-none' });

      const editorA = person('adm-editor-a', on('editor', scopeA));
      const seen = (await listPostsForAdmin(db, editorA, { query: suffix })).posts;
      expect(seen.map((post) => post.slug)).toEqual([mine.slug]);
      expect(seen[0]).toMatchObject({
        scopes: [{ id: scopeA, label: `Label ${label('adm-a')}` }],
        canPublish: false,
        canDelete: false,
      });
      expect(seen[0]!.categories.map((item) => item.slug)).toEqual([category.slug]);

      const manager = person('adm-manager', on('manager'));
      const all = (
        await listPostsForAdmin(db, manager, { query: `adm-` + suffix.slice(0, 0) + '' })
      ).posts;
      expect(all.map((post) => post.slug)).toEqual(
        expect.arrayContaining([mine.slug, theirs.slug, none.slug]),
      );
      expect(all.find((post) => post.slug === none.slug)).toMatchObject({
        scopes: [],
        canPublish: true,
        canDelete: true,
      });
    });

    it('lists a post with several scopes once, with its scope labels sorted', async () => {
      const scopeA = await makeScope('adm-multi-a');
      const scopeB = await makeScope('adm-multi-b');
      const scopeC = await makeScope('adm-multi-c');
      // Created in reverse order, so that the order of the labels is not the one of the rows.
      const post = await makePost({ slug: 'adm-multi', scopeIds: [scopeC, scopeB, scopeA] });
      const other = await makePost({ slug: 'adm-multi-other', scopeIds: [scopeC] });

      const holder = person('adm-multi-editor', on('editor', scopeA), on('editor', scopeB));
      const result = await listPostsForAdmin(db, holder, { query: suffix });
      expect(result.posts.map((item) => item.slug)).toEqual([post.slug]);
      expect(result.total).toBe(1);
      expect(result.posts[0]!.scopes).toEqual([
        { id: scopeA, label: `Label ${label('adm-multi-a')}` },
        { id: scopeB, label: `Label ${label('adm-multi-b')}` },
        { id: scopeC, label: `Label ${label('adm-multi-c')}` },
      ]);

      const onlyC = person('adm-multi-c', on('editor', scopeC));
      const seenByC = await listPostsForAdmin(db, onlyC, { query: suffix });
      expect(seenByC.posts.map((item) => item.slug).sort()).toEqual([post.slug, other.slug].sort());
    });

    it('shows nothing to someone who edits nothing', async () => {
      await makePost({ slug: 'adm-hidden' });
      expect(await listPostsForAdmin(db, viewer)).toMatchObject({ posts: [], total: 0 });
      expect(await listPostsForAdmin(db, person('adm-member', on('member')))).toMatchObject({
        posts: [],
        total: 0,
      });
    });

    it('lets an editor delete their own draft only', async () => {
      const scopeId = await makeScope('adm-own');
      const [author] = await db
        .insert(user)
        .values({
          id: label('adm-author'),
          name: 'Auteur',
          email: `${label('adm-author')}@hoopers-club.local`,
        })
        .returning();
      const editor: Actor = { userId: author!.id, assignments: [on('editor', scopeId)] };
      await makePost({
        slug: 'adm-own-draft',
        status: 'draft',
        start: null,
        scopeIds: [scopeId],
        createdBy: author!.id,
      });
      await makePost({ slug: 'adm-own-published', scopeIds: [scopeId], createdBy: author!.id });
      await makePost({
        slug: 'adm-other-draft',
        status: 'draft',
        start: null,
        scopeIds: [scopeId],
      });

      const list = (await listPostsForAdmin(db, editor, { query: suffix })).posts;
      const flag = (slug: string) => list.find((post) => post.slug === label(slug))?.canDelete;
      expect(flag('adm-own-draft')).toBe(true);
      expect(flag('adm-own-published')).toBe(false);
      expect(flag('adm-other-draft')).toBe(false);
    });

    it('filters by status, category and search, and pages', async () => {
      const category = await makeCategory('flt');
      const published = await makePost({
        slug: 'flt-published',
        title: 'Résultats du week-end',
        categoryIds: [category.id],
      });
      const draft = await makePost({
        slug: 'flt-draft',
        status: 'draft',
        start: null,
        categoryIds: [category.id],
      });
      await makePost({ slug: 'flt-other' });

      const list = async (options: Parameters<typeof listPostsForAdmin>[2]) =>
        (await listPostsForAdmin(db, admin, options)).posts.map((post) => post.slug);

      // A draft has no start date, so it is placed by its creation date, which is the most recent.
      expect(await list({ categoryId: category.id })).toEqual([draft.slug, published.slug]);
      expect(await list({ categoryId: category.id, status: 'draft' })).toEqual([draft.slug]);
      expect(await list({ query: 'résultats du week' })).toEqual(
        expect.arrayContaining([published.slug]),
      );
      expect(await list({ query: published.slug.toUpperCase() })).toEqual([published.slug]);
      // A search that holds a LIKE wildcard matches it as text.
      expect(await list({ query: '%' })).toEqual([]);
      // An id that is not an id is no filter, rather than a database error.
      expect(
        (await listPostsForAdmin(db, admin, { categoryId: 'not-an-id' })).total,
      ).toBeGreaterThan(2);

      const paged = await listPostsForAdmin(db, admin, { categoryId: category.id, page: 2 });
      expect(paged).toMatchObject({ page: 2, pageSize: 20, total: 2, posts: [] });
    });
  });

  describe('getPostForEditing and getNewPostChoices', () => {
    it('returns null for a post that does not exist or an id that is not an id', async () => {
      expect(await getPostForEditing(db, admin, randomUUID())).toBeNull();
      expect(await getPostForEditing(db, admin, 'nope')).toBeNull();
    });

    it('refuses someone who cannot edit the post', async () => {
      const scopeId = await makeScope('edit-a');
      const post = await makePost({ slug: 'edit-refused', scopeIds: [scopeId] });
      await expect(getPostForEditing(db, viewer, post.id)).rejects.toMatchObject({
        code: 'forbidden',
        reason: 'insufficient_role',
      });
      const other = person('edit-other', on('editor', await makeScope('edit-b')));
      const error = await getPostForEditing(db, other, post.id).catch((caught) => caught);
      expect(error).toBeInstanceOf(PostError);
      expect(error).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
    });

    it('gives the post, what it carries, the choices and the flags', async () => {
      const scopeA = await makeScope('edit-scope-a');
      const scopeB = await makeScope('edit-scope-b');
      const category = await makeCategory('edit');
      const tag = await makeTag('edit');
      const post = await makePost({
        slug: 'edit-full',
        scopeIds: [scopeA],
        categoryIds: [category.id],
        tagIds: [tag.id],
      });

      const scopedEditor = person('edit-scoped', on('editor', scopeA));
      const editable = (await getPostForEditing(db, scopedEditor, post.id))!;
      expect(editable.post).toMatchObject({ id: post.id, slug: post.slug, version: 1 });
      expect(editable.categories.map((item) => item.id)).toEqual([category.id]);
      expect(editable.tags.map((item) => item.id)).toEqual([tag.id]);
      expect(editable.categoryOptions.map((item) => item.id)).toContain(category.id);
      expect(editable.tagOptions.map((item) => item.id)).toContain(tag.id);
      expect(editable.scopeOptions.map((scope) => scope.id)).toEqual([scopeA]);
      expect(editable).toMatchObject({
        canBeUnscoped: false,
        canPublish: false,
        canDelete: false,
        canChangeScope: false,
      });

      const globalManager = person('edit-manager', on('manager'));
      const managed = (await getPostForEditing(db, globalManager, post.id))!;
      expect(managed.scopeOptions.map((scope) => scope.id)).toEqual(
        expect.arrayContaining([scopeA, scopeB]),
      );
      expect(managed).toMatchObject({
        canBeUnscoped: true,
        canPublish: true,
        canDelete: true,
        canChangeScope: true,
      });
    });

    it('gives the post with all its scopes to the holder of one of them', async () => {
      const scopeA = await makeScope('edit-multi-a');
      const scopeB = await makeScope('edit-multi-b');
      const post = await makePost({ slug: 'edit-multi', scopeIds: [scopeB, scopeA] });
      const editor = person('edit-multi', on('editor', scopeA));
      const editable = (await getPostForEditing(db, editor, post.id))!;
      expect([...editable.post.scopeIds].sort()).toEqual([scopeA, scopeB].sort());
      expect(editable.scopeOptions.map((scope) => scope.id)).toEqual([scopeA]);
      expect(editable).toMatchObject({ canChangeScope: false, canPublish: false });

      const manager = person('edit-multi-manager', on('manager', scopeA));
      expect((await getPostForEditing(db, manager, post.id))!).toMatchObject({
        canChangeScope: true,
        canPublish: true,
      });
    });

    it('gives the choices of a new post for each kind of actor', async () => {
      const scopeId = await makeScope('new-a');
      const scoped = await getNewPostChoices(db, person('new-scoped', on('editor', scopeId)));
      expect(scoped.scopeOptions.map((scope) => scope.id)).toEqual([scopeId]);
      expect(scoped).toMatchObject({ canBeUnscoped: false, canPublish: false });

      const scopedManager = await getNewPostChoices(
        db,
        person('new-scoped-manager', on('manager', scopeId)),
      );
      expect(scopedManager).toMatchObject({ canBeUnscoped: false, canPublish: true });

      const global = await getNewPostChoices(db, person('new-global', on('editor')));
      expect(global).toMatchObject({ canBeUnscoped: true, canPublish: false });
      expect(global.scopeOptions.map((scope) => scope.id)).toContain(scopeId);

      const none = await getNewPostChoices(db, viewer);
      expect(none).toMatchObject({ scopeOptions: [], canBeUnscoped: false, canPublish: false });
    });
  });

  describe('categories and tags', () => {
    it('counts the posts of each, searches and pages', async () => {
      const used = await makeCategory('tax-used', `Communiqués tax ${suffix}`);
      const free = await makeCategory('tax-free', `Zèbre tax ${suffix}`);
      const tag = await makeTag('tax-used', `Tournoi tax ${suffix}`);
      await makePost({ slug: 'tax-1', categoryIds: [used.id], tagIds: [tag.id] });
      await makePost({ slug: 'tax-2', categoryIds: [used.id] });

      const list = await listCategories(db, { query: `tax ${suffix}` });
      expect(list.items.map((item) => [item.slug, item.postCount])).toEqual([
        [used.slug, 2],
        [free.slug, 0],
      ]);
      expect(list).toMatchObject({ total: 2, page: 1, pageSize: 20 });

      expect(
        (await listCategories(db, { query: `ZÈBRE tax ${suffix}`, pageSize: 1 })).items.map(
          (i) => i.slug,
        ),
      ).toEqual([free.slug]);
      expect(
        (await listCategories(db, { query: `tax ${suffix}`, pageSize: 1, page: 2 })).items.map(
          (i) => i.slug,
        ),
      ).toEqual([free.slug]);
      expect((await listTags(db, { query: `tax ${suffix}` })).items).toEqual([
        { id: tag.id, slug: tag.slug, label: tag.label, postCount: 1 },
      ]);
    });

    it('reads one entry by id', async () => {
      const category = await makeCategory('tax-one');
      await makePost({ slug: 'tax-one', categoryIds: [category.id] });
      expect(await getTaxonomyEntry(db, 'category', category.id)).toMatchObject({
        slug: category.slug,
        postCount: 1,
      });
      expect(await getTaxonomyEntry(db, 'tag', category.id)).toBeNull();
      expect(await getTaxonomyEntry(db, 'category', 'nope')).toBeNull();
    });
  });

  describe('RSS feed and sitemap lists', () => {
    it('lists public posts only, newest first, with their summary and taxonomy', async () => {
      const category = await makeCategory('rss');
      const first = await makePost({
        slug: 'rss-new',
        start: daysAgo(1),
        excerpt: 'Extrait',
        categoryIds: [category.id],
      });
      const second = await makePost({
        slug: 'rss-old',
        start: daysAgo(3),
        categoryIds: [category.id],
        blocks: [{ minRole: 'public', markdown: 'Texte' }],
      });
      await makePost({ slug: 'rss-viewer', minRole: 'viewer' });
      await makePost({ slug: 'rss-draft', status: 'draft', start: null });
      await makePost({ slug: 'rss-expired', start: daysAgo(5), end: daysAgo(2) });
      await makePost({
        slug: 'rss-secret-block',
        start: daysAgo(2),
        blocks: [{ minRole: 'member', markdown: 'Réservé' }],
      });

      const feed = await listFeedPosts(db, now, 1000);
      const ours = feed.filter(
        (post) => post.slug.startsWith('rss-') && post.slug.endsWith(suffix),
      );
      expect(ours.map((post) => post.slug)).toEqual([
        first.slug,
        label('rss-secret-block'),
        second.slug,
      ]);
      expect(ours[0]).toMatchObject({ summary: 'Extrait', publishedAt: daysAgo(1) });
      expect(ours[0]!.categories.map((item) => item.slug)).toEqual([category.slug]);
      expect(ours[2]!.summary).toBe('Texte');
      expect(ours[1]!.summary).toBeNull();
      expect((await listFeedPosts(db, now, 2)).length).toBeLessThanOrEqual(2);
    });

    it('lists the public pages and posts for the sitemap, and nothing restricted', async () => {
      const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
      layoutIds.push(layout!.id);
      const makePage = async (slug: string, seed: Partial<typeof pages.$inferInsert> = {}) => {
        const [page] = await db
          .insert(pages)
          .values({
            layoutId: (await db.insert(layouts).values({ contentType: 'page' }).returning())[0]!.id,
            slug: label(slug),
            path: label(slug),
            position: 0,
            title: slug,
            publicationStatus: 'published',
            ...seed,
          })
          .returning();
        pageIds.push(page!.id);
        layoutIds.push(page!.layoutId);
        return page!;
      };
      const open = await makePage('sm-open');
      await makePage('sm-draft', { publicationStatus: 'draft' });
      await makePage('sm-member', { minRole: 'member' });
      await makePage('sm-expired', { publicationEndDate: daysAgo(1) });
      const post = await makePost({ slug: 'sm-post' });
      await makePost({ slug: 'sm-member-post', minRole: 'member' });
      await makePost({ slug: 'sm-draft-post', status: 'draft', start: null });

      const entries = await listSitemapEntries(db, now);
      const ourPages = entries.pages.filter(
        (page) => page.path.startsWith('sm-') && page.path.endsWith(suffix),
      );
      const ourPosts = entries.posts.filter(
        (entry) => entry.slug.startsWith('sm-') && entry.slug.endsWith(suffix),
      );
      expect(ourPages.map((page) => page.path)).toEqual([open.path]);
      expect(ourPosts.map((entry) => entry.slug)).toEqual([post.slug]);
      expect(ourPosts[0]!.updatedAt).toBeInstanceOf(Date);
    });
  });

  it('leaves the stored dates alone: a post is read as it was written', async () => {
    const post = await makePost({ slug: 'dates', start: daysAgo(4), end: daysAgo(-4) });
    const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
    expect(row!.publicationStartDate).toEqual(daysAgo(4));
    expect(row!.publicationEndDate).toEqual(daysAgo(-4));
  });
});
