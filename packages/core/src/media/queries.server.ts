// Reads of the media library (Drizzle).
import { schema } from '@hoopers-club/db';
import { and, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { type Executor, likePattern } from '../access/queries.server';
import { atLeast, effectiveRole } from '../access/rules';
import { type Actor, type Role, ROLES } from '../access/types';
import type { AllowedType } from './constants';
import type { Image, ImagesPage } from './types';

const { images, scopes } = schema;

/** Images are listed 24 to a page: a grid of 3, 4 or 6 columns fills it. */
export const IMAGES_PAGE_SIZE = 24;

/** A database row as the module sees it. The database only accepts the three allowed types. */
export function toImage(row: typeof images.$inferSelect): Image {
  return { ...row, mimeType: row.mimeType as AllowedType };
}

/** Whether a string can be an image id. A malformed one is "not found", not a database error. */
export function isImageId(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/** An image by id, or null. It checks no access: the caller applies `canViewImage`. */
export async function getImage(db: Executor, id: string): Promise<Image | null> {
  if (!isImageId(id)) return null;
  const [row] = await db.select().from(images).where(eq(images.id, id));
  return row ? toImage(row) : null;
}

/** The images with these ids, in no particular order. It checks no access. */
export async function getImagesByIds(db: Executor, ids: readonly string[]): Promise<Image[]> {
  const valid = ids.filter(isImageId);
  if (valid.length === 0) return [];
  const rows = await db.select().from(images).where(inArray(images.id, valid));
  return rows.map(toImage);
}

/**
 * The SQL condition for the images the actor may view: for each scope (and for no scope), the
 * minimum roles that the actor's effective role there reaches. Done in SQL so the pages and the
 * total only count what the actor can see.
 */
async function visibleTo(db: Executor, actor: Actor): Promise<SQL> {
  const reachable = (role: Role) => ROLES.filter((minimum) => atLeast(role, minimum));

  const scopeRoles = new Map<Role, string[]>();
  for (const { id } of await db.select({ id: scopes.id }).from(scopes)) {
    const role = effectiveRole(actor.assignments, id);
    scopeRoles.set(role, [...(scopeRoles.get(role) ?? []), id]);
  }

  const conditions = [
    and(
      isNull(images.scopeId),
      inArray(images.minRole, reachable(effectiveRole(actor.assignments, null))),
    ),
    ...[...scopeRoles].map(([role, ids]) =>
      and(inArray(images.scopeId, ids), inArray(images.minRole, reachable(role))),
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
  /** Keeps only the images of this scope, or of no scope with `null`. Omitted: every scope. */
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
        ? isNull(images.scopeId)
        : eq(images.scopeId, options.scopeId);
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

  return { images: rows.map(toImage), total: counted?.total ?? 0, page, pageSize };
}
