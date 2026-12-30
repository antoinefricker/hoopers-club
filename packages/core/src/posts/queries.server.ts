// Reads of the posts (Drizzle). `getPostForViewer` and `listPublicPosts` decide what a reader may
// see, applying the Publication rule and the role of each post; the others serve the
// administration, the RSS feed and the sitemap.
import { schema } from '@hoopers-club/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';

import { DEFAULT_PAGE_SIZE, type Executor, likePattern } from '../access/queries.server';
import { atLeast, effectiveRole } from '../access/rules';
import type { Actor, Role } from '../access/types';
import { getLayoutForViewer } from '../layouts/queries.server';
import type { AllowedType } from '../media/constants';
import type { ImageStorage } from '../media/storage.server';
import { imageUrl } from '../media/urls';
import { loadPageIndex } from '../pages/queries.server';
import { isPubliclyVisible } from '../pages/rules';
import type { PublicationStatus } from '../pages/types';
import { PostError } from './errors';
import { postSummary } from './excerpt';
import {
  canChangePostScope,
  canCreatePost,
  canDeleteOwnDraft,
  canDeletePost,
  canEditPost,
  canPublishPost,
  canViewPost,
  rolesAtOrBelow,
  viewerReach,
} from './rules';
import type {
  EditablePost,
  ExcerptBlock,
  FeedPost,
  NewPostChoices,
  PostListItem,
  PostRecord,
  PostsPage,
  PostView,
  PublicFeed,
  RssPost,
  ScopeOption,
  SitemapEntries,
  TaxonomyEntry,
  TaxonomyItem,
  TaxonomyKind,
  TaxonomyPage,
} from './types';

const {
  categories,
  images,
  layoutBlocks,
  postCategories,
  posts,
  postScopes,
  postTags,
  scopes,
  tags,
} = schema;

/** The posts of one page of the public feed. */
export const FEED_PAGE_SIZE = 10;
/** The posts of one page of the administration (the default page size of the lists). */
export const ADMIN_PAGE_SIZE = DEFAULT_PAGE_SIZE;
/** The newest posts of the RSS feed. */
export const RSS_POST_LIMIT = 20;

/**
 * A database row as the module sees it, with its scopes (the `post_scopes` rows). The database
 * only accepts the known values.
 */
export function toPostRecord(row: typeof posts.$inferSelect, scopeIds: string[]): PostRecord {
  return {
    ...row,
    scopeIds,
    minRole: row.minRole as Role,
    publicationStatus: row.publicationStatus as PublicationStatus,
  };
}

/** The scopes of each of the posts, by post id, ordered by label. */
export async function scopesOfPosts(
  db: Executor,
  postIds: string[],
): Promise<Map<string, ScopeOption[]>> {
  const byPost = new Map<string, ScopeOption[]>();
  if (postIds.length === 0) return byPost;
  const links = await db
    .select({ postId: postScopes.postId, id: scopes.id, label: scopes.label })
    .from(postScopes)
    .innerJoin(scopes, eq(postScopes.scopeId, scopes.id))
    .where(inArray(postScopes.postId, postIds))
    .orderBy(asc(scopes.label), asc(scopes.id));
  for (const { postId, id, label } of links) {
    byPost.set(postId, [...(byPost.get(postId) ?? []), { id, label }]);
  }
  return byPost;
}

/** Post rows with their scopes, in the order of the rows. */
export async function recordsOf(
  db: Executor,
  rows: (typeof posts.$inferSelect)[],
): Promise<PostRecord[]> {
  const found = await scopesOfPosts(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) =>
    toPostRecord(
      row,
      (found.get(row.id) ?? []).map((scope) => scope.id),
    ),
  );
}

/** A post row with its scopes, as the module sees it. */
export async function recordOf(db: Executor, row: typeof posts.$inferSelect): Promise<PostRecord> {
  const found = (await scopesOfPosts(db, [row.id])).get(row.id) ?? [];
  return toPostRecord(
    row,
    found.map((scope) => scope.id),
  );
}

const taxonomyTable = (kind: TaxonomyKind) => (kind === 'category' ? categories : tags);

/** The page number of a request: a positive integer, else the first page. */
function pageNumber(page: number | undefined): number {
  return Number.isInteger(page) && page! >= 1 ? page! : 1;
}

// ---- Taxonomy ------------------------------------------------------------------------------

/** The categories and tags of posts, by post id. */
async function taxonomyOf(
  db: Executor,
  postIds: readonly string[],
): Promise<Map<string, { categories: TaxonomyItem[]; tags: TaxonomyItem[] }>> {
  const result = new Map<string, { categories: TaxonomyItem[]; tags: TaxonomyItem[] }>();
  for (const id of postIds) result.set(id, { categories: [], tags: [] });
  if (postIds.length === 0) return result;

  const categoryRows = await db
    .select({
      postId: postCategories.postId,
      id: categories.id,
      slug: categories.slug,
      label: categories.label,
    })
    .from(postCategories)
    .innerJoin(categories, eq(postCategories.categoryId, categories.id))
    .where(inArray(postCategories.postId, [...postIds]))
    .orderBy(asc(categories.label));
  for (const { postId, ...item } of categoryRows) result.get(postId)?.categories.push(item);

  const tagRows = await db
    .select({ postId: postTags.postId, id: tags.id, slug: tags.slug, label: tags.label })
    .from(postTags)
    .innerJoin(tags, eq(postTags.tagId, tags.id))
    .where(inArray(postTags.postId, [...postIds]))
    .orderBy(asc(tags.label));
  for (const { postId, ...item } of tagRows) result.get(postId)?.tags.push(item);

  return result;
}

/** Every category or tag, by label: what a post form offers. */
async function taxonomyOptions(db: Executor, kind: TaxonomyKind): Promise<TaxonomyItem[]> {
  const table = taxonomyTable(kind);
  return db
    .select({ id: table.id, slug: table.slug, label: table.label })
    .from(table)
    .orderBy(asc(table.label), asc(table.id));
}

/**
 * The categories or the tags with the number of posts that carry each, filtered by a search on the
 * label and the slug, and paged. For the administration; it checks no access.
 */
export async function listTaxonomy(
  db: Executor,
  kind: TaxonomyKind,
  options: { query?: string; page?: number; pageSize?: number } = {},
): Promise<TaxonomyPage> {
  const table = taxonomyTable(kind);
  const link = kind === 'category' ? postCategories : postTags;
  const linkKey = kind === 'category' ? postCategories.categoryId : postTags.tagId;
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = pageNumber(options.page);
  const text = options.query?.trim();
  const where = text
    ? or(ilike(table.label, likePattern(text)), ilike(table.slug, likePattern(text)))
    : undefined;

  const [counted] = await db.select({ total: count() }).from(table).where(where);
  const rows = await db
    .select({
      id: table.id,
      slug: table.slug,
      label: table.label,
      postCount: sql<number>`(select count(*)::int from ${link} where ${linkKey} = ${table.id})`,
    })
    .from(table)
    .where(where)
    .orderBy(asc(table.label), asc(table.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items: TaxonomyEntry[] = rows;
  return { items, total: counted?.total ?? 0, page, pageSize };
}

/** A category or a tag by id, with its number of posts; null when it does not exist. */
export async function getTaxonomyEntry(
  db: Executor,
  kind: TaxonomyKind,
  id: string,
): Promise<TaxonomyEntry | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const table = taxonomyTable(kind);
  const link = kind === 'category' ? postCategories : postTags;
  const linkKey = kind === 'category' ? postCategories.categoryId : postTags.tagId;
  const [row] = await db
    .select({
      id: table.id,
      slug: table.slug,
      label: table.label,
      postCount: sql<number>`(select count(*)::int from ${link} where ${linkKey} = ${table.id})`,
    })
    .from(table)
    .where(eq(table.id, id));
  return row ?? null;
}

export const listCategories = (db: Executor, options?: Parameters<typeof listTaxonomy>[2]) =>
  listTaxonomy(db, 'category', options);
export const listTags = (db: Executor, options?: Parameters<typeof listTaxonomy>[2]) =>
  listTaxonomy(db, 'tag', options);

// ---- Visibility ----------------------------------------------------------------------------

/**
 * The SQL condition for the posts a reader may see in a listing: published, between the dates, and
 * with a minimum role the reader reaches on the scope of the post. It says the same as
 * `isPubliclyVisible` and `canViewPost`, in SQL, so pagination and totals only count what the
 * reader can see.
 */
export function visibleTo(viewer: Actor | null, now: Date): SQL {
  const reach = viewerReach(viewer);
  const audience = or(
    inArray(posts.minRole, rolesAtOrBelow(reach.globalRole)),
    ...reach.scopes.map(({ scopeId, role }) =>
      and(
        sql`exists (select 1 from ${postScopes} where ${postScopes.postId} = ${posts.id} and ${postScopes.scopeId} = ${scopeId})`,
        inArray(posts.minRole, rolesAtOrBelow(role)),
      ),
    ),
  )!;
  return and(
    eq(posts.publicationStatus, 'published'),
    or(isNull(posts.publicationStartDate), lte(posts.publicationStartDate, now)),
    or(isNull(posts.publicationEndDate), gt(posts.publicationEndDate, now)),
    audience,
  )!;
}

/** The posts the actor can edit: all of them with a global editor role, else those of their scopes. */
function editableBy(actor: Actor): SQL | null | undefined {
  if (atLeast(effectiveRole(actor.assignments, null), 'editor')) return undefined;
  const scopeIds = [
    ...new Set(
      actor.assignments
        .filter((assignment) => assignment.scopeId !== null)
        .filter((assignment) => atLeast(assignment.role, 'editor'))
        .map((assignment) => assignment.scopeId!),
    ),
  ];
  return scopeIds.length === 0
    ? null
    : sql`exists (select 1 from ${postScopes} where ${postScopes.postId} = ${posts.id} and ${inArray(postScopes.scopeId, scopeIds)})`;
}

// ---- Administration --------------------------------------------------------------------------

/** How many posts the actor can edit: the total `listPostsForAdmin` gives, without the rows. */
export async function countPostsForAdmin(db: Executor, actor: Actor): Promise<number> {
  const editable = editableBy(actor);
  if (editable === null) return 0;
  const [counted] = await db.select({ total: count() }).from(posts).where(editable);
  return counted?.total ?? 0;
}

export type ListPostsForAdminOptions = {
  /** Matches the title or the slug, partially and whatever the case. */
  query?: string;
  status?: PublicationStatus;
  categoryId?: string;
  page?: number;
};

/**
 * The posts the actor can edit, the most recent first, with what the list needs to show and to
 * offer. Posts they cannot edit are left out, and so are they from the total.
 */
export async function listPostsForAdmin(
  db: Executor,
  actor: Actor,
  options: ListPostsForAdminOptions = {},
): Promise<PostsPage> {
  const pageSize = ADMIN_PAGE_SIZE;
  const page = pageNumber(options.page);
  const editable = editableBy(actor);
  if (editable === null) return { posts: [], total: 0, page, pageSize };

  const text = options.query?.trim();
  const where = and(
    editable,
    text
      ? or(ilike(posts.title, likePattern(text)), ilike(posts.slug, likePattern(text)))
      : undefined,
    options.status ? eq(posts.publicationStatus, options.status) : undefined,
    options.categoryId && z.uuid().safeParse(options.categoryId).success
      ? inArray(
          posts.id,
          db
            .select({ id: postCategories.postId })
            .from(postCategories)
            .where(eq(postCategories.categoryId, options.categoryId)),
        )
      : undefined,
  );

  const [counted] = await db.select({ total: count() }).from(posts).where(where);
  const rows = await db
    .select({ post: posts })
    .from(posts)
    .where(where)
    .orderBy(desc(sql`coalesce(${posts.publicationStartDate}, ${posts.createdAt})`), asc(posts.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const ids = rows.map((row) => row.post.id);
  const carried = await taxonomyOf(db, ids);
  const scopesOf = await scopesOfPosts(db, ids);
  const items: PostListItem[] = rows.map(({ post: row }) => {
    const ownScopes = scopesOf.get(row.id) ?? [];
    const post = toPostRecord(
      row,
      ownScopes.map((scope) => scope.id),
    );
    const subject = { scopeIds: post.scopeIds };
    return {
      id: post.id,
      title: post.title,
      slug: post.slug,
      publicationStatus: post.publicationStatus,
      publicationStartDate: post.publicationStartDate,
      publicationEndDate: post.publicationEndDate,
      scopes: ownScopes,
      minRole: post.minRole,
      categories: carried.get(post.id)?.categories ?? [],
      tags: carried.get(post.id)?.tags ?? [],
      canPublish: canPublishPost(actor, subject).allowed,
      canDelete:
        canDeletePost(actor, subject).allowed || canDeleteOwnDraft(actor, subject, post).allowed,
    };
  });
  return { posts: items, total: counted?.total ?? 0, page, pageSize };
}

/** The scopes the actor may choose for a post: the ones they hold `editor` on. */
async function scopeOptionsFor(db: Executor, actor: Actor): Promise<ScopeOption[]> {
  const rows = await db
    .select({ id: scopes.id, label: scopes.label })
    .from(scopes)
    .orderBy(asc(scopes.label), asc(scopes.id));
  return rows.filter((scope) => canCreatePost(actor, { scopeIds: [scope.id] }).allowed);
}

/** The choices of the post form, for a new post. */
export async function getNewPostChoices(db: Executor, actor: Actor): Promise<NewPostChoices> {
  const scopeOptions = await scopeOptionsFor(db, actor);
  const canBeUnscoped = canCreatePost(actor, { scopeIds: [] }).allowed;
  return {
    categoryOptions: await taxonomyOptions(db, 'category'),
    tagOptions: await taxonomyOptions(db, 'tag'),
    scopeOptions,
    canBeUnscoped,
    canPublish:
      canPublishPost(actor, { scopeIds: [] }).allowed ||
      scopeOptions.some((scope) => canPublishPost(actor, { scopeIds: [scope.id] }).allowed),
  };
}

/**
 * A post for the form: its fields, what it carries, and what the actor may choose. Null when the
 * post does not exist (or the id is not an id); refused with `forbidden` when the actor cannot
 * edit it.
 */
export async function getPostForEditing(
  db: Executor,
  actor: Actor,
  postId: string,
): Promise<EditablePost | null> {
  if (!z.uuid().safeParse(postId).success) return null;
  const [row] = await db.select().from(posts).where(eq(posts.id, postId));
  if (!row) return null;
  const post = await recordOf(db, row);
  const subject = { scopeIds: post.scopeIds };
  const edit = canEditPost(actor, subject);
  if (!edit.allowed) throw new PostError('forbidden', edit.reason);

  const carried = (await taxonomyOf(db, [post.id])).get(post.id)!;
  return {
    post,
    categories: carried.categories,
    tags: carried.tags,
    categoryOptions: await taxonomyOptions(db, 'category'),
    tagOptions: await taxonomyOptions(db, 'tag'),
    scopeOptions: await scopeOptionsFor(db, actor),
    canBeUnscoped: canCreatePost(actor, { scopeIds: [] }).allowed,
    canPublish: canPublishPost(actor, subject).allowed,
    canDelete:
      canDeletePost(actor, subject).allowed || canDeleteOwnDraft(actor, subject, post).allowed,
    canChangeScope: canChangePostScope(actor, subject, subject).allowed,
  };
}

// ---- Public feed -----------------------------------------------------------------------------

/**
 * The summary of each post: its excerpt, else a preview of the first public markdown block of its
 * layout. Only blocks that are public are read, so the same text goes to every reader.
 */
async function summariesOf(
  db: Executor,
  rows: readonly { id: string; layoutId: string; excerpt: string | null }[],
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  const needing = rows.filter((row) => !row.excerpt?.trim());
  const blocksByLayout = new Map<string, ExcerptBlock[]>();
  if (needing.length > 0) {
    const blocks = await db
      .select({
        layoutId: layoutBlocks.layoutId,
        type: layoutBlocks.type,
        position: layoutBlocks.position,
        minRole: layoutBlocks.minRole,
        data: layoutBlocks.data,
      })
      .from(layoutBlocks)
      .where(
        and(
          inArray(
            layoutBlocks.layoutId,
            needing.map((row) => row.layoutId),
          ),
          eq(layoutBlocks.type, 'markdown'),
          eq(layoutBlocks.minRole, 'public'),
        ),
      );
    for (const { layoutId, ...block } of blocks) {
      blocksByLayout.set(layoutId, [
        ...(blocksByLayout.get(layoutId) ?? []),
        { ...block, minRole: block.minRole as Role },
      ]);
    }
  }
  for (const row of rows) {
    result.set(row.id, postSummary(row.excerpt, blocksByLayout.get(row.layoutId) ?? []));
  }
  return result;
}

/** The public SEO images of some posts, by image id, with their alternative text. */
async function publicImages(db: Executor, ids: readonly (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const result = new Map<
    string,
    { id: string; mimeType: AllowedType; minRole: Role; altText: string }
  >();
  if (wanted.length === 0) return result;
  const rows = await db
    .select({
      id: images.id,
      mimeType: images.mimeType,
      minRole: images.minRole,
      altText: images.altText,
    })
    .from(images)
    .where(and(inArray(images.id, wanted), eq(images.minRole, 'public')));
  for (const row of rows) {
    result.set(row.id, {
      ...row,
      mimeType: row.mimeType as AllowedType,
      minRole: row.minRole as Role,
    });
  }
  return result;
}

/** The categories or tags that carry a post the viewer may see: what the filter bar offers. */
async function choicesFor(
  db: Executor,
  kind: TaxonomyKind,
  viewer: Actor | null,
  now: Date,
): Promise<TaxonomyItem[]> {
  const table = taxonomyTable(kind);
  const link = kind === 'category' ? postCategories : postTags;
  const linkKey = kind === 'category' ? postCategories.categoryId : postTags.tagId;
  const linkPost = kind === 'category' ? postCategories.postId : postTags.postId;
  return db
    .select({ id: table.id, slug: table.slug, label: table.label })
    .from(table)
    .innerJoin(link, eq(linkKey, table.id))
    .innerJoin(posts, eq(posts.id, linkPost))
    .where(visibleTo(viewer, now))
    .groupBy(table.id)
    .orderBy(asc(table.label), asc(table.id));
}

export type ListPublicPostsOptions = {
  categorySlug?: string;
  tagSlug?: string;
  page?: number;
};

/**
 * The feed for a viewer (a visitor when null) at `now`: the posts they may see, newest first,
 * filtered by a category and a tag (both must match) and paged. A page after the last is bounded to
 * the last. A filter that names nothing gives an empty feed marked `filterUnknown`.
 */
export async function listPublicPosts(
  db: Executor,
  storage: ImageStorage,
  viewer: Actor | null,
  now: Date,
  options: ListPublicPostsOptions = {},
): Promise<PublicFeed> {
  const pageSize = FEED_PAGE_SIZE;
  const [categoryChoices, tagChoices] = await Promise.all([
    choicesFor(db, 'category', viewer, now),
    choicesFor(db, 'tag', viewer, now),
  ]);

  const find = async (kind: TaxonomyKind, slug: string | undefined) => {
    if (!slug) return null;
    const table = taxonomyTable(kind);
    const [row] = await db
      .select({ id: table.id, slug: table.slug, label: table.label })
      .from(table)
      .where(eq(table.slug, slug));
    return row ?? null;
  };
  const category = await find('category', options.categorySlug);
  const tag = await find('tag', options.tagSlug);
  const filterUnknown =
    (options.categorySlug !== undefined && !category) || (options.tagSlug !== undefined && !tag);
  if (filterUnknown) {
    return {
      posts: [],
      total: 0,
      page: 1,
      pageSize,
      category,
      tag,
      filterUnknown,
      categoryChoices,
      tagChoices,
    };
  }

  const where = and(
    visibleTo(viewer, now),
    category
      ? inArray(
          posts.id,
          db
            .select({ id: postCategories.postId })
            .from(postCategories)
            .where(eq(postCategories.categoryId, category.id)),
        )
      : undefined,
    tag
      ? inArray(
          posts.id,
          db.select({ id: postTags.postId }).from(postTags).where(eq(postTags.tagId, tag.id)),
        )
      : undefined,
  );

  const [counted] = await db.select({ total: count() }).from(posts).where(where);
  const total = counted?.total ?? 0;
  const page = Math.min(pageNumber(options.page), Math.max(1, Math.ceil(total / pageSize)));
  const rows = await db
    .select()
    .from(posts)
    .where(where)
    .orderBy(desc(posts.publicationStartDate), asc(posts.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const [carried, summaries, pictures] = await Promise.all([
    taxonomyOf(
      db,
      rows.map((row) => row.id),
    ),
    summariesOf(db, rows),
    publicImages(
      db,
      rows.map((row) => row.seoImageId),
    ),
  ]);
  const feed: FeedPost[] = rows.map((row) => {
    const picture = row.seoImageId ? pictures.get(row.seoImageId) : undefined;
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      publishedAt: row.publicationStartDate ?? row.createdAt,
      summary: summaries.get(row.id) ?? null,
      imageUrl: picture ? imageUrl(storage, picture, '800') : null,
      imageAlt: picture?.altText ?? null,
      categories: carried.get(row.id)?.categories ?? [],
      tags: carried.get(row.id)?.tags ?? [],
    };
  });
  return {
    posts: feed,
    total,
    page,
    pageSize,
    category,
    tag,
    filterUnknown: false,
    categoryChoices,
    tagChoices,
  };
}

// ---- Public post -----------------------------------------------------------------------------

/**
 * The answer to a request on a post slug for a viewer (a visitor when null) at `now`. Someone who
 * can edit the post reads it even when it is not public (so they can check their work); everyone
 * else needs the Publication rule and the role of the post. A post that is not public is
 * `not_found`, so nothing says it exists. The blocks are the ones the viewer's role allows.
 */
export async function getPostForViewer(
  db: Executor,
  storage: ImageStorage,
  viewer: Actor | null,
  rawSlug: string,
  now: Date,
): Promise<PostView> {
  const [row] = await db.select().from(posts).where(eq(posts.slug, rawSlug.trim().toLowerCase()));
  if (!row) return { kind: 'not_found' };
  const post = await recordOf(db, row);

  const canEdit = viewer !== null && canEditPost(viewer, { scopeIds: post.scopeIds }).allowed;
  let unpublished = false;
  if (!isPubliclyVisible(post, now)) {
    if (!canEdit) return { kind: 'not_found' };
    unpublished = true;
  } else if (!canEdit && !canViewPost(viewer, post)) {
    return { kind: viewer ? 'forbidden' : 'login_required' };
  }

  const blocks =
    (await getLayoutForViewer(db, storage, viewer, post.layoutId, {
      scopeIds: post.scopeIds,
    })) ?? [];
  const carried = (await taxonomyOf(db, [post.id])).get(post.id)!;
  const picture = post.seoImageId
    ? (await publicImages(db, [post.seoImageId])).get(post.seoImageId)
    : undefined;
  const summary = (await summariesOf(db, [post])).get(post.id) ?? null;

  return {
    kind: 'post',
    post: {
      id: post.id,
      slug: post.slug,
      title: post.title,
      publicationStatus: post.publicationStatus,
      publishedAt: post.publicationStartDate,
      categories: carried.categories,
      tags: carried.tags,
    },
    blocks,
    seo: {
      title: post.seoTitle?.trim() || post.title,
      description: post.seoDescription?.trim() || summary,
      // A SEO image must be public; one that became restricted since is left out.
      imageUrl: picture ? imageUrl(storage, picture, '1600') : null,
    },
    unpublished,
    canEdit,
    restricted: unpublished || post.minRole !== 'public',
  };
}

// ---- RSS feed and sitemap --------------------------------------------------------------------

/**
 * The newest posts for the RSS feed: public content only, whoever asks, so the feed does not
 * depend on a session.
 */
export async function listFeedPosts(
  db: Executor,
  now: Date,
  limit: number = RSS_POST_LIMIT,
): Promise<RssPost[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(visibleTo(null, now))
    .orderBy(desc(posts.publicationStartDate), asc(posts.id))
    .limit(Math.max(1, Math.floor(limit)));
  const [carried, summaries] = await Promise.all([
    taxonomyOf(
      db,
      rows.map((row) => row.id),
    ),
    summariesOf(db, rows),
  ]);
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    summary: summaries.get(row.id) ?? null,
    publishedAt: row.publicationStartDate ?? row.createdAt,
    categories: carried.get(row.id)?.categories ?? [],
    tags: carried.get(row.id)?.tags ?? [],
  }));
}

/** The public pages and posts for the sitemap: what a visitor can read, nothing else. */
export async function listSitemapEntries(db: Executor, now: Date): Promise<SitemapEntries> {
  const index = await loadPageIndex(db);
  const publicPages = index
    .inTreeOrder()
    .filter(
      (page) => isPubliclyVisible(page, now) && index.effectiveOf(page.id).minRole === 'public',
    )
    .map((page) => ({ path: page.path, updatedAt: page.updatedAt }));

  const publicPosts = await db
    .select({ slug: posts.slug, updatedAt: posts.updatedAt })
    .from(posts)
    .where(visibleTo(null, now))
    .orderBy(desc(posts.publicationStartDate), asc(posts.id));
  return { pages: publicPages, posts: publicPosts };
}
