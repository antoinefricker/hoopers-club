// Writes of the posts, and of the categories and tags: create, update and delete (Drizzle). A post
// and its layout are written together in one transaction, so a refusal of either leaves nothing
// behind. Updating a post locks its row first, so two saves of the same post cannot both pass the
// version check.
import { type Database, schema } from '@hoopers-club/db';
import { and, count, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation, UNIQUE_VIOLATION } from '../access/errors';
import type { Executor } from '../access/queries.server';
import { sameScopes } from '../access/rules';
import type { Actor } from '../access/types';
import { LayoutError } from '../layouts/errors';
import { createLayout, deleteLayout, saveLayout } from '../layouts/mutations.server';
import { getLayoutForEditing } from '../layouts/queries.server';
import type { EditableLayout, SaveLayoutInput } from '../layouts/types';
import { getImage } from '../media/queries.server';
import { imageUsableIn } from '../media/rules';
import { validateSlug } from '../pages/rules';
import { PostError, TaxonomyError } from './errors';
import { recordOf, toPostRecord } from './queries.server';
import {
  canChangePostMinRole,
  canChangePostScope,
  canCreatePost,
  canDeleteOwnDraft,
  canDeletePost,
  canEditPost,
  canManageTaxonomy,
  canPublishPost,
  canSetPostMinRole,
  type PostDecision,
} from './rules';
import {
  parsePostInput,
  parseTaxonomyInput,
  parseUpdatePostInput,
  type PostInput,
  type TaxonomyInput,
} from './schemas';
import type { PostRecord, TaxonomyItem, TaxonomyKind } from './types';

const { categories, postCategories, posts, postScopes, postTags, tags } = schema;

/** A database, or a transaction of one: both can open a (nested) transaction. */
type Transactional = Executor & Pick<Database, 'transaction'>;

/** A refusal of the rules, as the error the web app maps to a message. */
function requireAllowed(decision: PostDecision) {
  if (!decision.allowed) throw new PostError('forbidden', decision.reason);
}

/** The SEO image must exist and be public: it is shown to everyone, and by its public address. */
async function requirePublicImage(
  db: Executor,
  imageId: string | null,
  scopeIds: readonly string[],
) {
  if (imageId === null) return;
  const image = await getImage(db, imageId);
  if (!image || image.minRole !== 'public') throw new PostError('seo_image_not_public');
  if (!imageUsableIn(image, scopeIds)) throw new PostError('seo_image_out_of_scope');
}

/**
 * The end date follows the start date, and a published post has a start date: the feed is ordered
 * by it. The form fills the start date with the current time for a new post.
 */
function requireValidDates(
  input: Pick<PostInput, 'publicationStatus' | 'publicationStartDate' | 'publicationEndDate'>,
) {
  const { publicationStatus: status, publicationStartDate: start, publicationEndDate: end } = input;
  if (start && end && end <= start) throw new PostError('invalid_publication_dates');
  if (status === 'published' && !start) throw new PostError('invalid_publication_dates');
}

function requireValidSlug(slug: string) {
  // Posts live under `/blog/`, so the reserved top-level slugs of the pages do not apply.
  if (!validateSlug(slug, { atRoot: false }).valid) throw new PostError('invalid_slug');
}

/** The categories and the tags must exist: a missing one is named, so the form can say which. */
async function requireTaxonomy(db: Executor, input: Pick<PostInput, 'categoryIds' | 'tagIds'>) {
  if (input.categoryIds.length > 0) {
    const found = await db
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.id, input.categoryIds));
    if (found.length !== input.categoryIds.length) throw new PostError('invalid_category');
  }
  if (input.tagIds.length > 0) {
    const found = await db.select({ id: tags.id }).from(tags).where(inArray(tags.id, input.tagIds));
    if (found.length !== input.tagIds.length) throw new PostError('invalid_tag');
  }
}

/** Replaces the scopes of a post. */
async function writePostScopes(tx: Executor, postId: string, scopeIds: readonly string[]) {
  await tx.delete(postScopes).where(eq(postScopes.postId, postId));
  if (scopeIds.length > 0) {
    await tx.insert(postScopes).values(scopeIds.map((scopeId) => ({ postId, scopeId })));
  }
}

/** Replaces the categories and the tags of a post by the given sets. */
async function writeTaxonomy(
  tx: Executor,
  postId: string,
  input: Pick<PostInput, 'categoryIds' | 'tagIds'>,
) {
  await tx.delete(postCategories).where(eq(postCategories.postId, postId));
  if (input.categoryIds.length > 0) {
    await tx
      .insert(postCategories)
      .values(input.categoryIds.map((categoryId) => ({ postId, categoryId })));
  }
  await tx.delete(postTags).where(eq(postTags.postId, postId));
  if (input.tagIds.length > 0) {
    await tx.insert(postTags).values(input.tagIds.map((tagId) => ({ postId, tagId })));
  }
}

/** Maps a database refusal that a bad id in the input can cause. */
function mapInputFailure(error: unknown): never {
  if (isConstraintViolation(error, UNIQUE_VIOLATION, 'posts_slug_unique')) {
    throw new PostError('slug_taken');
  }
  if (
    isConstraintViolation(
      error,
      FOREIGN_KEY_VIOLATION,
      'post_categories_category_id_categories_id_fk',
    )
  ) {
    throw new PostError('invalid_category');
  }
  if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION, 'post_tags_tag_id_tags_id_fk')) {
    throw new PostError('invalid_tag');
  }
  if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new PostError('invalid_input');
  throw error;
}

/** Whether two dates are the same instant, or both missing. */
function sameDate(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

export type SavedPost = { post: PostRecord; layout: EditableLayout };

/**
 * Creates a post and its layout in one transaction. The person needs the edit right on the scope
 * of the post (a global role for a post with no scope); a status other than `draft` needs
 * `manager`, and the minimum role goes up to the person's own. `layoutInput` holds the blocks of
 * the editor: its `expectedVersion` is ignored, since the layout is created here.
 */
export async function createPost(
  db: Transactional,
  actor: Actor,
  rawInput: unknown,
  layoutInput?: SaveLayoutInput,
): Promise<SavedPost> {
  const input = parsePostInput(rawInput);
  const subject = { scopeIds: input.scopeIds };

  return db.transaction(async (tx) => {
    requireAllowed(canCreatePost(actor, subject));
    requireValidSlug(input.slug);
    requireValidDates(input);
    if (input.publicationStatus !== 'draft') requireAllowed(canPublishPost(actor, subject));
    requireAllowed(canSetPostMinRole(actor, subject, input.minRole));
    await requirePublicImage(tx, input.seoImageId, input.scopeIds);
    await requireTaxonomy(tx, input);

    const layout = await createLayout(tx, actor, subject, 'post');
    try {
      const [row] = await tx
        .insert(posts)
        .values({
          layoutId: layout.id,
          slug: input.slug,
          title: input.title,
          excerpt: input.excerpt,
          publicationStatus: input.publicationStatus,
          publicationStartDate: input.publicationStartDate,
          publicationEndDate: input.publicationEndDate,
          minRole: input.minRole,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          seoImageId: input.seoImageId,
          createdBy: actor.userId,
        })
        .returning();
      await writePostScopes(tx, row!.id, input.scopeIds);
      await writeTaxonomy(tx, row!.id, input);

      const saved = layoutInput
        ? await saveLayout(tx, actor, layout.id, subject, {
            ...layoutInput,
            expectedVersion: layout.version,
          })
        : layout;
      return { post: toPostRecord(row!, input.scopeIds), layout: saved };
    } catch (error) {
      if (error instanceof LayoutError || error instanceof PostError) throw error;
      return mapInputFailure(error);
    }
  });
}

/**
 * Saves a post, and its layout when `layoutInput` is given, in one transaction. The post version
 * and the layout version must be the ones that were loaded (`conflict` otherwise, nothing
 * changed). Each field that changes goes through its rule: status and dates need `manager`, the
 * scope needs `manager` and a scope the person holds, and the minimum role is capped at the
 * person's own, both the old one and the new one. The layout is checked against the scope the
 * post had when it was loaded. Categories and tags are replaced as sets.
 */
export async function updatePost(
  db: Transactional,
  actor: Actor,
  postId: string,
  rawInput: unknown,
  layoutInput?: SaveLayoutInput,
): Promise<SavedPost> {
  const input = parseUpdatePostInput(rawInput);
  if (!z.uuid().safeParse(postId).success) throw new PostError('not_found');

  return db.transaction(async (tx) => {
    // The row is locked until the end: a second save waits, then sees the new version.
    const [found] = await tx.select().from(posts).where(eq(posts.id, postId)).for('update');
    if (!found) throw new PostError('not_found');
    const post = await recordOf(tx, found);

    const currentSubject = { scopeIds: post.scopeIds };
    const nextSubject = { scopeIds: input.scopeIds };
    requireAllowed(canEditPost(actor, currentSubject));
    if (post.version !== input.expectedVersion) throw new PostError('conflict');

    requireValidSlug(input.slug);
    requireValidDates(input);

    const statusChanged =
      input.publicationStatus !== post.publicationStatus ||
      !sameDate(input.publicationStartDate, post.publicationStartDate) ||
      !sameDate(input.publicationEndDate, post.publicationEndDate);
    if (statusChanged) requireAllowed(canPublishPost(actor, currentSubject));

    const scopeChanged = !sameScopes(input.scopeIds, post.scopeIds);
    if (scopeChanged) {
      requireAllowed(canChangePostScope(actor, currentSubject, nextSubject));
    }
    // Nobody opens up a post restricted above their rank, or restricts one above it.
    requireAllowed(canChangePostMinRole(actor, nextSubject, post.minRole, input.minRole));

    if (input.seoImageId !== post.seoImageId || scopeChanged) {
      await requirePublicImage(tx, input.seoImageId, input.scopeIds);
    }
    await requireTaxonomy(tx, input);

    try {
      const [row] = await tx
        .update(posts)
        .set({
          slug: input.slug,
          title: input.title,
          excerpt: input.excerpt,
          publicationStatus: input.publicationStatus,
          publicationStartDate: input.publicationStartDate,
          publicationEndDate: input.publicationEndDate,
          minRole: input.minRole,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          seoImageId: input.seoImageId,
          version: post.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, post.id))
        .returning();
      if (scopeChanged) await writePostScopes(tx, post.id, input.scopeIds);
      await writeTaxonomy(tx, post.id, input);

      const layout = layoutInput
        ? await saveLayout(tx, actor, post.layoutId, currentSubject, layoutInput)
        : (await getLayoutForEditing(tx, actor, post.layoutId, currentSubject))!;
      return { post: toPostRecord(row!, input.scopeIds), layout };
    } catch (error) {
      if (error instanceof LayoutError || error instanceof PostError) throw error;
      return mapInputFailure(error);
    }
  });
}

/**
 * Deletes a post with its layout, its categories and its tags (the links go with it). A `manager`
 * of its scope may; an editor only deletes their own draft. A menu item that pointed to the post
 * keeps its row with no post, which is how a broken link is recognised.
 */
export async function deletePost(db: Transactional, actor: Actor, postId: string): Promise<void> {
  if (!z.uuid().safeParse(postId).success) throw new PostError('not_found');

  await db.transaction(async (tx) => {
    const [found] = await tx.select().from(posts).where(eq(posts.id, postId)).for('update');
    if (!found) throw new PostError('not_found');
    const post = await recordOf(tx, found);

    const subject = { scopeIds: post.scopeIds };
    const asManager = canDeletePost(actor, subject);
    if (!asManager.allowed && !canDeleteOwnDraft(actor, subject, post).allowed) {
      requireAllowed(asManager);
    }

    // The post goes first: it holds the layout with a `restrict` key.
    await tx.delete(posts).where(eq(posts.id, post.id));
    await deleteLayout(tx, actor, post.layoutId, subject);
  });
}

// ---- Categories and tags -----------------------------------------------------------------------

const taxonomyTable = (kind: TaxonomyKind) => (kind === 'category' ? categories : tags);

function requireTaxonomyManager(actor: Actor) {
  if (!canManageTaxonomy(actor)) throw new TaxonomyError('forbidden');
}

/** The database error of a slug or a label that is already used. */
function mapTaxonomyFailure(error: unknown): never {
  for (const table of ['categories', 'tags']) {
    if (isConstraintViolation(error, UNIQUE_VIOLATION, `${table}_slug_unique`)) {
      throw new TaxonomyError('slug_taken');
    }
    if (isConstraintViolation(error, UNIQUE_VIOLATION, `${table}_label_lower_unique`)) {
      throw new TaxonomyError('label_taken');
    }
  }
  throw error;
}

async function createTaxonomy(
  db: Executor,
  kind: TaxonomyKind,
  actor: Actor,
  rawInput: unknown,
): Promise<TaxonomyItem> {
  requireTaxonomyManager(actor);
  const input: TaxonomyInput = parseTaxonomyInput(rawInput);
  const table = taxonomyTable(kind);
  try {
    const [row] = await db
      .insert(table)
      .values(input)
      .returning({ id: table.id, slug: table.slug, label: table.label });
    return row!;
  } catch (error) {
    return mapTaxonomyFailure(error);
  }
}

async function updateTaxonomy(
  db: Executor,
  kind: TaxonomyKind,
  actor: Actor,
  id: string,
  rawInput: unknown,
): Promise<TaxonomyItem> {
  requireTaxonomyManager(actor);
  if (!z.uuid().safeParse(id).success) throw new TaxonomyError('not_found');
  const input: TaxonomyInput = parseTaxonomyInput(rawInput);
  const table = taxonomyTable(kind);
  try {
    const [row] = await db
      .update(table)
      .set(input)
      .where(eq(table.id, id))
      .returning({ id: table.id, slug: table.slug, label: table.label });
    if (!row) throw new TaxonomyError('not_found');
    return row;
  } catch (error) {
    if (error instanceof TaxonomyError) throw error;
    return mapTaxonomyFailure(error);
  }
}

export const createCategory = (db: Executor, actor: Actor, rawInput: unknown) =>
  createTaxonomy(db, 'category', actor, rawInput);
export const createTag = (db: Executor, actor: Actor, rawInput: unknown) =>
  createTaxonomy(db, 'tag', actor, rawInput);
export const updateCategory = (db: Executor, actor: Actor, id: string, rawInput: unknown) =>
  updateTaxonomy(db, 'category', actor, id, rawInput);
export const updateTag = (db: Executor, actor: Actor, id: string, rawInput: unknown) =>
  updateTaxonomy(db, 'tag', actor, id, rawInput);

/**
 * Deletes a category. A category that posts still use is refused with `in_use` and the number of
 * posts, so the administration says what to do first.
 */
export async function deleteCategory(db: Transactional, actor: Actor, id: string): Promise<void> {
  requireTaxonomyManager(actor);
  if (!z.uuid().safeParse(id).success) throw new TaxonomyError('not_found');

  await db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, id))
      .for('update');
    if (!found) throw new TaxonomyError('not_found');

    const [used] = await tx
      .select({ postCount: count() })
      .from(postCategories)
      .where(eq(postCategories.categoryId, id));
    if (used && used.postCount > 0) throw new TaxonomyError('in_use', used.postCount);

    try {
      await tx.delete(categories).where(eq(categories.id, id));
    } catch (error) {
      // A post took the category after the check.
      if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new TaxonomyError('in_use');
      throw error;
    }
  });
}

/**
 * Deletes a tag. The posts that carry it lose it; the number is returned, so the screen can say
 * how many were concerned.
 */
export async function deleteTag(
  db: Transactional,
  actor: Actor,
  id: string,
): Promise<{ removedFromPosts: number }> {
  requireTaxonomyManager(actor);
  if (!z.uuid().safeParse(id).success) throw new TaxonomyError('not_found');

  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.id, id))
      .for('update');
    if (!found) throw new TaxonomyError('not_found');

    const [used] = await tx
      .select({ postCount: count() })
      .from(postTags)
      .where(eq(postTags.tagId, id));
    await tx.delete(tags).where(and(eq(tags.id, id)));
    return { removedFromPosts: used?.postCount ?? 0 };
  });
}
