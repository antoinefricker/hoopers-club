// Writes of the pages: create, update, reorder and delete (Drizzle). Each one runs in a
// transaction that first takes one lock for the whole page tree, so paths, positions and the
// depth limit stay consistent when two people edit at once. A page and its layout are written
// together, so a refusal of either leaves nothing behind.
import { type Database, schema } from '@hoopers-club/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation, UNIQUE_VIOLATION } from '../access/errors';
import type { Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
import { LayoutError } from '../layouts/errors';
import { createLayout, deleteLayout, saveLayout } from '../layouts/mutations.server';
import { getLayoutForEditing } from '../layouts/queries.server';
import type { EditableLayout, SaveLayoutInput } from '../layouts/types';
import { getImage } from '../media/queries.server';
import { PageError } from './errors';
import { loadPageIndex, toPageRecord } from './queries.server';
import {
  canChangeMinRole,
  canChangeScope,
  canCreatePage,
  canDeleteDraft,
  canDeletePage,
  canEditPage,
  canHaveChild,
  canMovePage,
  canPublish,
  canSetMinRole,
  type PageDecision,
  resolveEffective,
  validateSlug,
} from './rules';
import {
  type PageInput,
  parsePageInput,
  parseRepositionPageInput,
  parseUpdatePageInput,
  type UpdatePageInput,
} from './schemas';
import { type PageIndex, reorderable } from './tree';
import type { PageRecord } from './types';

const { pages, redirects } = schema;

/** A database, or a transaction of one: both can open a (nested) transaction. */
type Transactional = Executor & Pick<Database, 'transaction'>;

/** The key of the lock that serialises every write to the page tree. */
const PAGE_TREE_LOCK = 7_008_001;

async function lockPageTree(tx: Executor) {
  await tx.execute(sql`select pg_advisory_xact_lock(${PAGE_TREE_LOCK})`);
}

/** A refusal of the rules, as the error the web app maps to a message. */
function requireAllowed(decision: PageDecision) {
  if (decision.allowed) return;
  // These two are about the shape of the tree, not about who asks.
  if (decision.reason === 'home_page' || decision.reason === 'max_depth') {
    throw new PageError(decision.reason);
  }
  throw new PageError('forbidden', decision.reason);
}

/** The database error of a path or slug that is already used. */
function isSlugTaken(error: unknown): boolean {
  return (
    isConstraintViolation(error, UNIQUE_VIOLATION, 'pages_path_unique') ||
    isConstraintViolation(error, UNIQUE_VIOLATION, 'pages_parent_id_slug_unique')
  );
}

/** Maps a database refusal that a bad id in the input can cause. */
function mapInputFailure(error: unknown): never {
  if (isSlugTaken(error)) throw new PageError('slug_taken');
  if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new PageError('invalid_input');
  throw error;
}

/** The SEO image must exist and be public: it is shown to everyone, and by its public address. */
async function requirePublicImage(db: Executor, imageId: string | null) {
  if (imageId === null) return;
  const image = await getImage(db, imageId);
  if (!image || image.minRole !== 'public') throw new PageError('seo_image_not_public');
}

function requireOrderedDates(
  input: Pick<PageInput, 'publicationStartDate' | 'publicationEndDate'>,
) {
  const { publicationStartDate: start, publicationEndDate: end } = input;
  if (start && end && end <= start) throw new PageError('invalid_publication_dates');
}

/** The path of a page: its parent's path plus its slug. The home page has an empty path. */
function pathOf(parent: PageRecord | undefined, slug: string): string {
  return parent ? `${parent.path}/${slug}` : slug;
}

/**
 * Checks the slug and the place in the tree for a page that goes under `parent` (a root page when
 * undefined). The home page is the root page with an empty slug.
 */
function checkPlacement(parent: PageRecord | undefined, parentDepth: number, slug: string) {
  if (slug === '') {
    // The home page: no parent.
    if (parent) throw new PageError('invalid_slug');
    return;
  }
  const check = validateSlug(slug, { atRoot: parent === undefined });
  if (!check.valid) throw new PageError(check.reason);
  if (parent) requireAllowed(canHaveChild(parent, parentDepth));
}

/** The position that puts a page last among the pages of `parentId`. */
function lastPosition(index: PageIndex, parentId: string | null, exceptId?: string): number {
  const siblings = reorderable(index.childrenOf.get(parentId) ?? []).filter(
    (page) => page.id !== exceptId,
  );
  return siblings.length === 0 ? 0 : Math.max(...siblings.map((page) => page.position)) + 1;
}

export type SavedPage = { page: PageRecord; layout: EditableLayout };

/**
 * Creates a page and its layout, last among its siblings, in one transaction. A scoped person
 * needs the edit right on the parent's scope and a global one for a root page; the status, the
 * scope and the role are checked like in `updatePage`. `layoutInput` holds the blocks of the
 * editor: its `expectedVersion` is ignored, since the layout is created here. A path that an old
 * redirect used now belongs to the page.
 */
export async function createPage(
  db: Transactional,
  actor: Actor,
  rawInput: unknown,
  layoutInput?: SaveLayoutInput,
): Promise<SavedPage> {
  const input = parsePageInput(rawInput);

  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const index = await loadPageIndex(tx);

    const parent = input.parentId ? index.byId.get(input.parentId) : undefined;
    if (input.parentId && !parent) throw new PageError('invalid_parent');
    const parentChain = parent ? index.chainOf(parent.id) : [];
    const parentSubject = parent ? { scopeId: resolveEffective(parentChain).scopeId } : null;

    requireAllowed(canCreatePage(actor, parentSubject));
    checkPlacement(parent, parentChain.length, input.slug);
    requireOrderedDates(input);
    await requirePublicImage(tx, input.seoImageId);

    const subject = {
      scopeId: resolveEffective([
        { scopeMode: input.scope.mode, scopeId: input.scope.scopeId, minRole: input.minRole },
        ...parentChain,
      ]).scopeId,
    };
    const home = input.slug === '';
    // The home page is shown to everyone, so only a global manager creates it.
    if (home) requireAllowed(canPublish(actor, { scopeId: null }));
    if (input.publicationStatus !== 'draft') requireAllowed(canPublish(actor, subject));
    if (input.scope.mode !== 'inherit') {
      requireAllowed(canChangeScope(actor, parentSubject ?? { scopeId: null }, input.scope));
    }
    if (input.minRole !== null) requireAllowed(canSetMinRole(actor, subject, input.minRole));

    const path = pathOf(parent, input.slug);
    if ([...index.byId.values()].some((page) => page.path === path)) {
      throw new PageError('slug_taken');
    }

    const layout = await createLayout(tx, actor, subject, 'page');
    try {
      const [row] = await tx
        .insert(pages)
        .values({
          layoutId: layout.id,
          parentId: parent?.id ?? null,
          slug: input.slug,
          path,
          position: lastPosition(index, parent?.id ?? null),
          title: input.title,
          publicationStatus: input.publicationStatus,
          publicationStartDate: input.publicationStartDate,
          publicationEndDate: input.publicationEndDate,
          scopeMode: input.scope.mode,
          scopeId: input.scope.scopeId,
          minRole: input.minRole,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          seoImageId: input.seoImageId,
          createdBy: actor.userId,
        })
        .returning();
      // The page wins over an old redirect that used its path.
      await tx.delete(redirects).where(eq(redirects.fromPath, path));

      const saved = layoutInput
        ? await saveLayout(tx, actor, layout.id, subject, {
            ...layoutInput,
            expectedVersion: layout.version,
          })
        : layout;
      return { page: toPageRecord(row!), layout: saved };
    } catch (error) {
      if (error instanceof LayoutError || error instanceof PageError) throw error;
      return mapInputFailure(error);
    }
  });
}

/** Whether two dates are the same instant, or both missing. */
function sameDate(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

/**
 * Saves a page, and its layout when `layoutInput` is given, in one transaction. The page version
 * and the layout version must be the ones that were loaded (`conflict` otherwise, nothing
 * changed). Each field that changes goes through its rule: status and dates need `manager`, the
 * scope needs `manager` and a scope the person holds, the role is capped at the person's own, a
 * move needs the edit right on the new parent. A new slug or parent rewrites the path of the page
 * and of its descendants, and leaves a redirect from every old path (except for a draft, which was
 * not public, and for the home page, which has no path to leave). The layout is checked against
 * the scope the page had when it was loaded.
 */
export async function updatePage(
  db: Transactional,
  actor: Actor,
  pageId: string,
  rawInput: unknown,
  layoutInput?: SaveLayoutInput,
): Promise<SavedPage> {
  const input: UpdatePageInput = parseUpdatePageInput(rawInput);
  if (!z.uuid().safeParse(pageId).success) throw new PageError('not_found');

  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const index = await loadPageIndex(tx);
    const page = index.byId.get(pageId);
    if (!page) throw new PageError('not_found');

    const current = index.effectiveOf(page.id);
    const currentSubject = { scopeId: current.scopeId };
    requireAllowed(canEditPage(actor, currentSubject));
    if (page.version !== input.expectedVersion) throw new PageError('conflict');

    const home = page.path === '';
    const parent = input.parentId ? index.byId.get(input.parentId) : undefined;
    if (input.parentId && !parent) throw new PageError('invalid_parent');
    const subtree = index.subtreeIds(page.id);
    if (parent && subtree.has(parent.id)) throw new PageError('invalid_parent');
    const parentChain = parent ? index.chainOf(parent.id) : [];
    const parentSubject = parent ? { scopeId: resolveEffective(parentChain).scopeId } : null;

    if (home && (input.slug !== '' || input.parentId !== null)) throw new PageError('home_page');
    if (!home && input.slug === '') throw new PageError('invalid_slug');
    // The page and what is under it must still fit in 3 levels under the new parent.
    checkPlacement(parent, parentChain.length + index.height(page.id) - 1, input.slug);
    requireOrderedDates(input);

    const moved = input.parentId !== page.parentId;
    if (moved) requireAllowed(canMovePage(actor, page, currentSubject, parentSubject));

    const statusChanged =
      input.publicationStatus !== page.publicationStatus ||
      !sameDate(input.publicationStartDate, page.publicationStartDate) ||
      !sameDate(input.publicationEndDate, page.publicationEndDate);
    if (statusChanged) requireAllowed(canPublish(actor, currentSubject));

    const scopeChanged =
      input.scope.mode !== page.scopeMode || input.scope.scopeId !== page.scopeId;
    if (scopeChanged) requireAllowed(canChangeScope(actor, currentSubject, input.scope));

    // Who may view the page changes with its own role, with its scope and with a move (the role
    // is inherited). Compare the effective audience before and after, so that nobody opens up a
    // page restricted above their rank, or restricts one above it, whatever the field they use.
    const nextEffective = resolveEffective([
      { scopeMode: input.scope.mode, scopeId: input.scope.scopeId, minRole: input.minRole },
      ...parentChain,
    ]);
    requireAllowed(canChangeMinRole(actor, current, nextEffective));

    if (input.seoImageId !== page.seoImageId) await requirePublicImage(tx, input.seoImageId);

    // New paths for the page and its descendants.
    const newPath = pathOf(parent, input.slug);
    const renames = planRenames(index, page, newPath);

    try {
      await renameDescendants(tx, page, renames);
      const [row] = await tx
        .update(pages)
        .set({
          parentId: parent?.id ?? null,
          slug: input.slug,
          path: newPath,
          ...(moved ? { position: lastPosition(index, parent?.id ?? null, page.id) } : {}),
          title: input.title,
          publicationStatus: input.publicationStatus,
          publicationStartDate: input.publicationStartDate,
          publicationEndDate: input.publicationEndDate,
          scopeMode: input.scope.mode,
          scopeId: input.scope.scopeId,
          minRole: input.minRole,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          seoImageId: input.seoImageId,
          version: page.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(pages.id, page.id))
        .returning();

      await recordRedirects(tx, renames);

      const layout = await saveLayoutOf(tx, actor, page, currentSubject, layoutInput);
      return { page: toPageRecord(row!), layout };
    } catch (error) {
      if (error instanceof LayoutError || error instanceof PageError) throw error;
      return mapInputFailure(error);
    }
  });
}

/** A page whose path changes, with the path it leaves and the one it takes. */
type PathRename = { node: PageRecord; from: string; to: string };

/**
 * The renames when `page` takes `newPath`: the page itself and every descendant, each keeping its
 * path under the new one. Nothing is renamed when the path does not change. Refuses with
 * `slug_taken` when a page outside the subtree already holds one of the new paths.
 */
function planRenames(index: PageIndex, page: PageRecord, newPath: string): PathRename[] {
  if (newPath === page.path) return [];
  const subtree = index.subtreeIds(page.id);
  const renames = [...subtree].map((id) => {
    const node = index.byId.get(id)!;
    return { node, from: node.path, to: newPath + node.path.slice(page.path.length) };
  });
  const taken = new Set(
    [...index.byId.values()].filter((node) => !subtree.has(node.id)).map((node) => node.path),
  );
  if (renames.some((rename) => taken.has(rename.to))) throw new PageError('slug_taken');
  return renames;
}

/** Writes the new path of every renamed descendant; the caller writes the page's own row. */
async function renameDescendants(tx: Executor, page: PageRecord, renames: PathRename[]) {
  for (const rename of renames) {
    if (rename.node.id === page.id) continue;
    await tx.update(pages).set({ path: rename.to }).where(eq(pages.id, rename.node.id));
  }
}

/**
 * Settles the redirects of a set of renames, once the pages hold their new paths. The pages now
 * own these paths, so no redirect may keep them; the old path of a page that was public points to
 * the page. A draft was never public, and the home page has no path to leave.
 */
async function recordRedirects(tx: Executor, renames: PathRename[]) {
  if (renames.length === 0) return;
  await tx.delete(redirects).where(
    inArray(
      redirects.fromPath,
      renames.map((rename) => rename.to),
    ),
  );
  const leaving = renames.filter(
    (rename) => rename.from !== '' && rename.node.publicationStatus !== 'draft',
  );
  if (leaving.length > 0) {
    await tx
      .insert(redirects)
      .values(leaving.map((rename) => ({ fromPath: rename.from, pageId: rename.node.id })))
      .onConflictDoUpdate({
        target: redirects.fromPath,
        set: { pageId: sql`excluded.page_id` },
      });
  }
}

/** Saves the layout of a page when the form carried one; the layout is checked as it was loaded. */
async function saveLayoutOf(
  tx: Transactional,
  actor: Actor,
  page: PageRecord,
  subject: { scopeId: string | null },
  layoutInput: SaveLayoutInput | undefined,
): Promise<EditableLayout> {
  if (layoutInput) return saveLayout(tx, actor, page.layoutId, subject, layoutInput);
  return (await getLayoutForEditing(tx, actor, page.layoutId, subject))!;
}

/**
 * Moves a page one place up or down among its siblings (the home page is not one of them), and
 * renumbers them so positions stay distinct. Returns whether anything moved: at an edge it does
 * nothing. Needs the edit right on the page.
 */
export async function movePage(
  db: Transactional,
  actor: Actor,
  pageId: string,
  direction: 'up' | 'down',
): Promise<boolean> {
  if (!z.uuid().safeParse(pageId).success) throw new PageError('not_found');

  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const index = await loadPageIndex(tx);
    const page = index.byId.get(pageId);
    if (!page) throw new PageError('not_found');
    requireAllowed(canEditPage(actor, { scopeId: index.effectiveOf(page.id).scopeId }));
    if (page.path === '') throw new PageError('home_page');

    const siblings = reorderable(index.childrenOf.get(page.parentId) ?? []);
    const from = siblings.findIndex((sibling) => sibling.id === page.id);
    const to = direction === 'up' ? from - 1 : from + 1;
    if (to < 0 || to >= siblings.length) return false;

    const reordered = [...siblings];
    [reordered[from], reordered[to]] = [reordered[to]!, reordered[from]!];
    for (const [position, sibling] of reordered.entries()) {
      if (sibling.position !== position) {
        await tx.update(pages).set({ position }).where(eq(pages.id, sibling.id));
      }
    }
    return true;
  });
}

/** What `repositionPage` did: whether the order or the parent changed, and whether paths did. */
export type RepositionResult = { moved: boolean; pathChanged: boolean };

/**
 * Drops a page under `parentId` (none for a root page), right after the sibling `afterId` (none to
 * put it first), and renumbers the siblings. The anchor is a sibling, not an index, because a
 * person only sees the pages they can edit: pages they cannot see keep their order. Staying under
 * the same parent is a reorder and needs the edit right on the page. A new parent is a move, which
 * goes through the same rules as the page form: the edit right on the new parent, the depth limit
 * counting the moved subtree, a slug free under the new parent and an audience the person may set.
 * It rewrites the paths of the page and its descendants, leaves redirects from the old ones and
 * bumps the page version, so a form opened before the move gets a `conflict`. Returns
 * `{ moved: false }` when the page is already there.
 */
export async function repositionPage(
  db: Transactional,
  actor: Actor,
  pageId: string,
  rawInput: unknown,
): Promise<RepositionResult> {
  const input = parseRepositionPageInput(rawInput);
  if (!z.uuid().safeParse(pageId).success) throw new PageError('not_found');

  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const index = await loadPageIndex(tx);
    const page = index.byId.get(pageId);
    if (!page) throw new PageError('not_found');

    const current = index.effectiveOf(page.id);
    const currentSubject = { scopeId: current.scopeId };
    requireAllowed(canEditPage(actor, currentSubject));
    if (page.path === '') throw new PageError('home_page');

    const parent = input.parentId ? index.byId.get(input.parentId) : undefined;
    if (input.parentId && !parent) throw new PageError('invalid_parent');
    if (parent && index.subtreeIds(page.id).has(parent.id)) throw new PageError('invalid_parent');
    const moved = (parent?.id ?? null) !== page.parentId;

    // The place among the siblings that stay: the anchor must be one of them.
    const others = reorderable(index.childrenOf.get(parent?.id ?? null) ?? []).filter(
      (sibling) => sibling.id !== page.id,
    );
    let at = 0;
    if (input.afterId !== null) {
      const anchor = others.findIndex((sibling) => sibling.id === input.afterId);
      if (anchor === -1) throw new PageError('invalid_position');
      at = anchor + 1;
    }
    const order = [...others.slice(0, at), page, ...others.slice(at)];

    let renames: ReturnType<typeof planRenames> = [];
    if (moved) {
      const parentChain = parent ? index.chainOf(parent.id) : [];
      const parentSubject = parent ? { scopeId: resolveEffective(parentChain).scopeId } : null;
      // The page and what is under it must still fit in 3 levels under the new parent.
      checkPlacement(parent, parentChain.length + index.height(page.id) - 1, page.slug);
      requireAllowed(canMovePage(actor, page, currentSubject, parentSubject));
      // The role is inherited, so a move changes who may view the page: the same rule as in the form.
      const next = resolveEffective([
        { scopeMode: page.scopeMode, scopeId: page.scopeId, minRole: page.minRole },
        ...parentChain,
      ]);
      requireAllowed(canChangeMinRole(actor, current, next));
      renames = planRenames(index, page, pathOf(parent, page.slug));
    }

    try {
      await renameDescendants(tx, page, renames);
      let changed = moved;
      for (const [position, sibling] of order.entries()) {
        if (sibling.id === page.id) {
          if (moved) {
            await tx
              .update(pages)
              .set({
                parentId: parent?.id ?? null,
                path: pathOf(parent, page.slug),
                position,
                version: page.version + 1,
                updatedAt: new Date(),
              })
              .where(eq(pages.id, page.id));
          } else if (sibling.position !== position) {
            await tx.update(pages).set({ position }).where(eq(pages.id, sibling.id));
            changed = true;
          }
        } else if (sibling.position !== position) {
          await tx.update(pages).set({ position }).where(eq(pages.id, sibling.id));
          changed = true;
        }
      }
      await recordRedirects(tx, renames);
      return { moved: changed, pathChanged: renames.length > 0 };
    } catch (error) {
      if (error instanceof PageError) throw error;
      return mapInputFailure(error);
    }
  });
}

/**
 * Deletes a page with its layout and its redirects. A `manager` of its scope may; an editor only
 * deletes their own draft; the home page needs a global admin. A page with children is refused, so
 * the administration says what to do first.
 */
export async function deletePage(db: Transactional, actor: Actor, pageId: string): Promise<void> {
  if (!z.uuid().safeParse(pageId).success) throw new PageError('not_found');

  await db.transaction(async (tx) => {
    await lockPageTree(tx);
    const index = await loadPageIndex(tx);
    const page = index.byId.get(pageId);
    if (!page) throw new PageError('not_found');

    const subject = { scopeId: index.effectiveOf(page.id).scopeId };
    const asManager = canDeletePage(actor, subject, page);
    if (!asManager.allowed && !canDeleteDraft(actor, subject, page).allowed) {
      requireAllowed(asManager);
    }
    if ((index.childrenOf.get(page.id) ?? []).length > 0) throw new PageError('has_children');

    // The page goes first: it holds the layout with a `restrict` key. Its redirects go with it.
    await tx.delete(pages).where(eq(pages.id, page.id));
    await deleteLayout(tx, actor, page.layoutId, subject);
  });
}
