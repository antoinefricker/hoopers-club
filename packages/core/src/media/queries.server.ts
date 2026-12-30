// Reads of the media library (Drizzle).
import { schema } from '@hoopers-club/db';
import { and, desc, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { type Executor, likePattern } from '../access/queries.server';
import { atLeast, effectiveRole } from '../access/rules';
import { type Actor, type Role, ROLES } from '../access/types';
import type { AllowedType } from './constants';
import type { Image, ImagesPage } from './types';

const { images, imageScopes, scopes } = schema;

/** Images are listed 24 to a page: a grid of 3, 4 or 6 columns fills it. */
export const IMAGES_PAGE_SIZE = 24;

/**
 * A database row as the module sees it, with its scopes (the `image_scopes` rows). The database
 * only accepts the three allowed types.
 */
export function toImage(row: typeof images.$inferSelect, scopeIds: string[]): Image {
  return { ...row, mimeType: row.mimeType as AllowedType, scopeIds };
}

/** The scopes of each of the images, by image id, in a stable order. */
async function scopeIdsByImage(db: Executor, imageIds: string[]): Promise<Map<string, string[]>> {
  const byImage = new Map<string, string[]>();
  if (imageIds.length === 0) return byImage;
  const links = await db
    .select()
    .from(imageScopes)
    .where(inArray(imageScopes.imageId, imageIds))
    .orderBy(imageScopes.scopeId);
  for (const { imageId, scopeId } of links) {
    byImage.set(imageId, [...(byImage.get(imageId) ?? []), scopeId]);
  }
  return byImage;
}

/** Image rows with their scopes, in the order of the rows. */
export async function withScopes(
  db: Executor,
  rows: (typeof images.$inferSelect)[],
): Promise<Image[]> {
  const scopeIds = await scopeIdsByImage(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toImage(row, scopeIds.get(row.id) ?? []));
}

/** Whether a string can be an image id. A malformed one is "not found", not a database error. */
export function isImageId(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** An image by id, or null. It checks no access: the caller applies `canViewImage`. */
export async function getImage(db: Executor, id: string): Promise<Image | null> {
  if (!isImageId(id)) return null;
  const [row] = await db.select().from(images).where(eq(images.id, id));
  return row ? ((await withScopes(db, [row]))[0] ?? null) : null;
}

/** The images with these ids, in no particular order. It checks no access. */
export async function getImagesByIds(db: Executor, ids: readonly string[]): Promise<Image[]> {
  const valid = ids.filter(isImageId);
  if (valid.length === 0) return [];
  const rows = await db.select().from(images).where(inArray(images.id, valid));
  return withScopes(db, rows);
}

/** The condition that an image has one of `scopeIds` among its scopes. */
const hasScopeIn = (scopeIds: string[]) =>
  sql`exists (select 1 from ${imageScopes} where ${imageScopes.imageId} = ${images.id} and ${inArray(imageScopes.scopeId, scopeIds)})`;

/**
 * The SQL condition for the images the actor may view: the minimum roles that their global role
 * reaches, for any image, and for each role they hold on some scopes, the minimum roles it reaches
 * on the images that have one of those scopes. Done in SQL so the pages and the total only count
 * what the actor can see.
 */
async function visibleTo(db: Executor, actor: Actor): Promise<SQL> {
  const reachable = (role: Role) => ROLES.filter((minimum) => atLeast(role, minimum));
  const globalRole = effectiveRole(actor.assignments, null);

  const scopeRoles = new Map<Role, string[]>();
  for (const { id } of await db.select({ id: scopes.id }).from(scopes)) {
    const role = effectiveRole(actor.assignments, id);
    if (atLeast(globalRole, role)) continue;
    scopeRoles.set(role, [...(scopeRoles.get(role) ?? []), id]);
  }

  const conditions = [
    inArray(images.minRole, reachable(globalRole)),
    ...[...scopeRoles].map(([role, ids]) =>
      and(hasScopeIn(ids), inArray(images.minRole, reachable(role))),
    ),
  ];
  return or(...conditions)!;
}

export type ListImagesOptions = {
  /** Matches the file name or the alternative text, partially and whatever the case. */
  query?: string;
  /** Keeps only the images whose minimum role is this one. */
  minRole?: Role;
  /** Keeps only the images that someone holding this role could view (its level or below). */
  visibleBy?: Role;
  /** Keeps only the images that have this scope, or no scope with `null`. Omitted: every scope. */
  scopeId?: string | null;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

/** The images the actor may view, newest first, filtered by a search and paged. */
export async function listImages(
  db: Executor,
  actor: Actor,
  options: ListImagesOptions = {},
): Promise<ImagesPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? IMAGES_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const query = options.query?.trim();
  const search = query
    ? or(ilike(images.filename, likePattern(query)), ilike(images.altText, likePattern(query)))
    : undefined;
  const byRole = options.minRole ? eq(images.minRole, options.minRole) : undefined;
  const byScope =
    options.scopeId === undefined
      ? undefined
      : options.scopeId === null
        ? sql`not exists (select 1 from ${imageScopes} where ${imageScopes.imageId} = ${images.id})`
        : hasScopeIn([options.scopeId]);
  const byViewer = options.visibleBy
    ? inArray(
        images.minRole,
        ROLES.filter((minimum) => atLeast(options.visibleBy!, minimum)),
      )
    : undefined;
  const where = and(await visibleTo(db, actor), search, byRole, byScope, byViewer);

  const [counted] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(images)
    .where(where);
  const rows = await db
    .select()
    .from(images)
    .where(where)
    .orderBy(desc(images.createdAt), desc(images.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { images: await withScopes(db, rows), total: counted?.total ?? 0, page, pageSize };
}
