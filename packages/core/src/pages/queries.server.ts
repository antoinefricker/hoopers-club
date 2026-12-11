// Reads of the pages (Drizzle). `getPageForViewer` is the only one that decides what a reader may
// see, applying the Publication rule and the role of the page; the others serve the
// administration and leave the caller to apply the rules before writing.
import { schema } from '@hoopers-club/db';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
import { getLayoutForViewer } from '../layouts/queries.server';
import { getImage } from '../media/queries.server';
import type { ImageStorage } from '../media/storage.server';
import { imageUrl } from '../media/urls';
import { PageError } from './errors';
import {
  canCreatePage,
  canDeleteDraft,
  canDeletePage,
  canEditPage,
  canHaveChild,
  canPublish,
  canViewPage,
  isPubliclyVisible,
  normalizePagePath,
  resolveEffective,
} from './rules';
import { indexPages, type PageIndex, reorderable } from './tree';
import type {
  EditablePage,
  EffectivePage,
  PageRecord,
  PageScopeMode,
  PageTreeItem,
  PageView,
  ParentOption,
  PublicationStatus,
  SeoData,
} from './types';

const { pages, redirects } = schema;

/** A database row as the module sees it. The database only accepts the known values. */
export function toPageRecord(row: typeof pages.$inferSelect): PageRecord {
  return {
    ...row,
    scopeMode: row.scopeMode as PageScopeMode,
    publicationStatus: row.publicationStatus as PublicationStatus,
  };
}

/** Every page, in no particular order. */
export async function loadPageIndex(db: Executor): Promise<PageIndex> {
  return indexPages((await db.select().from(pages)).map(toPageRecord));
}

/** A manager deletes a page; an editor deletes their own drafts (see `deletePage`). */
function mayDelete(actor: Actor, subject: { scopeId: string | null }, page: PageRecord): boolean {
  return (
    canDeletePage(actor, subject, page).allowed || canDeleteDraft(actor, subject, page).allowed
  );
}

const NO_PARENT: EffectivePage = { scopeId: null, minRole: 'public' };

/**
 * The pages the actor could choose as a parent: not the home page, not the page being edited or
 * one of its descendants, deep enough to keep the page and its own subtree within 3 levels, and
 * whose scope the actor may create under. In tree order.
 */
function parentOptionsFor(
  index: PageIndex,
  actor: Actor,
  editingId: string | null,
): ParentOption[] {
  const excluded = editingId ? index.subtreeIds(editingId) : new Set<string>();
  const subtreeHeight = editingId ? index.height(editingId) : 1;
  const options: ParentOption[] = [];
  for (const page of index.inTreeOrder()) {
    if (excluded.has(page.id)) continue;
    const depth = index.chainOf(page.id).length;
    if (!canHaveChild(page, depth + subtreeHeight - 1).allowed) continue;
    const { scopeId, minRole } = index.effectiveOf(page.id);
    if (!canCreatePage(actor, { scopeId }).allowed) continue;
    options.push({ id: page.id, title: page.title, path: page.path, depth, scopeId, minRole });
  }
  return options;
}

/** The parents the actor may choose for a new page (or for the page `editingId`). */
export async function listParentOptions(
  db: Executor,
  actor: Actor,
  editingId: string | null = null,
): Promise<ParentOption[]> {
  return parentOptionsFor(await loadPageIndex(db), actor, editingId);
}

/**
 * The pages the actor can edit, in tree order, with what the list needs to show and to offer.
 * Pages they cannot edit are left out.
 */
export async function listPageTree(db: Executor, actor: Actor): Promise<PageTreeItem[]> {
  const index = await loadPageIndex(db);
  const items: PageTreeItem[] = [];
  for (const page of index.inTreeOrder()) {
    const chain = index.chainOf(page.id);
    const effective = index.effectiveOf(page.id);
    const subject = { scopeId: effective.scopeId };
    if (!canEditPage(actor, subject).allowed) continue;

    const siblings = reorderable(index.childrenOf.get(page.parentId) ?? []);
    const position = siblings.findIndex((sibling) => sibling.id === page.id);
    items.push({
      id: page.id,
      title: page.title,
      path: page.path,
      parentId: page.parentId,
      depth: chain.length,
      publicationStatus: page.publicationStatus,
      publicationStartDate: page.publicationStartDate,
      publicationEndDate: page.publicationEndDate,
      scopeMode: page.scopeMode,
      minRole: page.minRole,
      effective,
      hasChildren: (index.childrenOf.get(page.id) ?? []).length > 0,
      canPublish: canPublish(actor, subject).allowed,
      canDelete: mayDelete(actor, subject, page),
      canMoveUp: position > 0,
      canMoveDown: position >= 0 && position < siblings.length - 1,
    });
  }
  return items;
}

/**
 * A page for the form: its fields, what it inherits, and the parents it may move under. Null when
 * the page does not exist (or the id is not an id); refused with `forbidden` when the actor cannot
 * edit it.
 */
export async function getPageForEditing(
  db: Executor,
  actor: Actor,
  pageId: string,
): Promise<EditablePage | null> {
  if (!z.uuid().safeParse(pageId).success) return null;
  const index = await loadPageIndex(db);
  const page = index.byId.get(pageId);
  if (!page) return null;

  const chain = index.chainOf(page.id);
  const effective = index.effectiveOf(page.id);
  const subject = { scopeId: effective.scopeId };
  const edit = canEditPage(actor, subject);
  if (!edit.allowed) throw new PageError('forbidden', edit.reason);

  return {
    page,
    effective,
    inherited: page.parentId ? index.effectiveOf(page.parentId) : NO_PARENT,
    depth: chain.length,
    hasChildren: (index.childrenOf.get(page.id) ?? []).length > 0,
    canPublish: canPublish(actor, subject).allowed,
    canDelete: mayDelete(actor, subject, page),
    parentOptions: parentOptionsFor(index, actor, page.id),
    canBeRoot: page.path !== '' && canCreatePage(actor, null).allowed,
  };
}

/** The page at `path` with its ancestors (the page first). */
async function pageChain(db: Executor, path: string): Promise<PageRecord[] | null> {
  const [row] = await db.select().from(pages).where(eq(pages.path, path));
  if (!row) return null;
  const chain = [toPageRecord(row)];
  while (chain.at(-1)!.parentId && chain.length < 10) {
    const [parent] = await db
      .select()
      .from(pages)
      .where(eq(pages.id, chain.at(-1)!.parentId!));
    if (!parent) break;
    chain.push(toPageRecord(parent));
  }
  return chain;
}

export type FoundPage =
  | { kind: 'page'; /** The page first, then its parent, up to the root. */ chain: PageRecord[] }
  | {
      kind: 'redirect';
      /** The current path of the page that the old path pointed to. */ to: string;
    };

/**
 * What lives at a stored path (see `normalizePagePath`): a page with its ancestors, or the current
 * path of the page that an old path points to, or null. It takes no access decision.
 */
export async function findPageByPath(db: Executor, path: string): Promise<FoundPage | null> {
  const chain = await pageChain(db, path);
  if (chain) return { kind: 'page', chain };

  const [target] = await db
    .select({ path: pages.path })
    .from(redirects)
    .innerJoin(pages, eq(redirects.pageId, pages.id))
    .where(eq(redirects.fromPath, path));
  return target ? { kind: 'redirect', to: target.path } : null;
}

type Access =
  | { kind: 'page'; effective: EffectivePage; unpublished: boolean; canEdit: boolean }
  | { kind: 'login_required' | 'forbidden' | 'not_found' };

/**
 * Whether the viewer may read the page. Someone who can edit it reads it even when it is not
 * public (so they can check their work); everyone else needs the Publication rule and the role of
 * the page. A page that is not public is `not_found`, so nothing says it exists.
 */
function accessTo(chain: PageRecord[], viewer: Actor | null, now: Date): Access {
  const page = chain[0]!;
  const effective = resolveEffective(chain);
  const canEdit = viewer !== null && canEditPage(viewer, { scopeId: effective.scopeId }).allowed;

  if (!isPubliclyVisible(page, now)) {
    return canEdit
      ? { kind: 'page', effective, unpublished: true, canEdit }
      : { kind: 'not_found' };
  }
  if (canEdit || canViewPage(viewer, effective)) {
    return { kind: 'page', effective, unpublished: false, canEdit };
  }
  return { kind: viewer ? 'forbidden' : 'login_required' };
}

/** The tags of a public page: its SEO title (else its title), description and public image. */
async function seoOf(db: Executor, storage: ImageStorage, page: PageRecord): Promise<SeoData> {
  const image = page.seoImageId ? await getImage(db, page.seoImageId) : null;
  return {
    title: page.seoTitle?.trim() || page.title,
    description: page.seoDescription?.trim() || null,
    // A SEO image must be public; one that became restricted since is left out.
    imageUrl: image && image.minRole === 'public' ? imageUrl(storage, image, '1600') : null,
  };
}

/**
 * The answer to a request on a path (any spelling: see `normalizePagePath`), for a viewer (a
 * visitor when null) at `now`. An old path answers `redirect` only when its page would be
 * readable or would ask the visitor to sign in, so a redirect never shows that a hidden page
 * exists. The blocks are the ones the viewer's role allows.
 */
export async function getPageForViewer(
  db: Executor,
  storage: ImageStorage,
  viewer: Actor | null,
  rawPath: string,
  now: Date,
): Promise<PageView> {
  const found = await findPageByPath(db, normalizePagePath(rawPath));
  if (!found) return { kind: 'not_found' };

  if (found.kind === 'redirect') {
    const target = await pageChain(db, found.to);
    if (!target || accessTo(target, viewer, now).kind === 'not_found') return { kind: 'not_found' };
    return { kind: 'redirect', to: `/${found.to}` };
  }

  const access = accessTo(found.chain, viewer, now);
  if (access.kind !== 'page') return { kind: access.kind };

  const page = found.chain[0]!;
  const blocks =
    (await getLayoutForViewer(db, storage, viewer, page.layoutId, {
      scopeId: access.effective.scopeId,
    })) ?? [];

  return {
    kind: 'page',
    page: {
      id: page.id,
      title: page.title,
      path: page.path,
      publicationStatus: page.publicationStatus,
    },
    blocks,
    seo: await seoOf(db, storage, page),
    unpublished: access.unpublished,
    canEdit: access.canEdit,
    restricted: access.unpublished || access.effective.minRole !== 'public',
  };
}
