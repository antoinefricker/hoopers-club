import { schema } from '@hoopers-club/db';
import { and, asc, count, desc, eq, ilike, ne, or } from 'drizzle-orm';

import { DEFAULT_PAGE_SIZE, type Executor, likePattern } from '../access/queries.server';
import type { RedirectsPage, RedirectTarget } from './types';

const { pages, redirects } = schema;

export type ListRedirectsPageOptions = { query?: string; page?: number; pageSize?: number };

/**
 * The redirects with their target page, newest first, filtered by a search on the old address and
 * on the title and path of the target, and paged.
 */
export async function listRedirectsPage(
  db: Executor,
  options: ListRedirectsPageOptions = {},
): Promise<RedirectsPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const text = options.query?.trim();
  const where = text
    ? or(
        ilike(redirects.fromPath, likePattern(text)),
        ilike(pages.title, likePattern(text)),
        ilike(pages.path, likePattern(text)),
      )
    : undefined;

  const [counted] = await db
    .select({ total: count() })
    .from(redirects)
    .innerJoin(pages, eq(redirects.pageId, pages.id))
    .where(where);
  const rows = await db
    .select({
      id: redirects.id,
      fromPath: redirects.fromPath,
      createdAt: redirects.createdAt,
      pageId: pages.id,
      title: pages.title,
      path: pages.path,
      status: pages.publicationStatus,
    })
    .from(redirects)
    .innerJoin(pages, eq(redirects.pageId, pages.id))
    .where(where)
    .orderBy(desc(redirects.createdAt), asc(redirects.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    redirects: rows.map((row) => ({
      id: row.id,
      fromPath: row.fromPath,
      createdAt: row.createdAt,
      page: {
        id: row.pageId,
        title: row.title,
        path: row.path,
        isDraft: row.status === 'draft',
      },
    })),
    total: counted?.total ?? 0,
    page,
    pageSize,
  };
}

export const TARGET_SEARCH_LIMIT = 20;

/**
 * The pages an admin may point a redirect at, found by title or path. Drafts are left out: they
 * were never public, so nothing links to them. The home page is a valid target.
 */
export async function searchRedirectTargets(
  db: Executor,
  query: string | undefined,
): Promise<RedirectTarget[]> {
  const text = query?.trim();
  return db
    .select({ id: pages.id, title: pages.title, path: pages.path })
    .from(pages)
    .where(
      and(
        ne(pages.publicationStatus, 'draft'),
        text
          ? or(ilike(pages.title, likePattern(text)), ilike(pages.path, likePattern(text)))
          : undefined,
      ),
    )
    .orderBy(asc(pages.title), asc(pages.id))
    .limit(TARGET_SEARCH_LIMIT);
}
