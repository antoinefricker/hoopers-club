// Pages: static content organised as a tree, each carrying a layout. The rules (effective scope
// and role, publication, rights) are in `packages/core/pages`; this file only stores them.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { minRole, scopes } from './access';
import { user } from './auth';
import { layouts } from './layouts';
import { images } from './media';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** The publication status of a page or a post. Exported for the posts table. */
export const publicationStatus = pgEnum('publication_status', ['draft', 'published', 'withdrawn']);

/**
 * How a page gets its scopes: from its parent (`inherit`) or from its own list (`own`, in
 * `page_scopes`), which replaces the parent's; an empty own list means no scope. The effective
 * scopes are computed by walking the ancestors, so nothing has to be rewritten when a parent
 * changes.
 */
export const pageScopeMode = pgEnum('page_scope_mode', ['inherit', 'own']);

/**
 * A page. `path` is the parent's path plus the slug, stored because URLs need it, and empty for
 * the home page. `min_role` null means the page inherits the role of its parent (`public` at the
 * root). `version` goes up with every save, so two people cannot overwrite each other silently.
 */
export const pages = pgTable(
  'pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // A layout belongs to one page; it cannot be deleted while the page exists.
    layoutId: uuid('layout_id')
      .notNull()
      .unique()
      .references(() => layouts.id, { onDelete: 'restrict' }),
    // A page with children cannot be deleted: the administration says so.
    parentId: uuid('parent_id').references((): AnyPgColumn => pages.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    path: text('path').notNull().unique(),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    publicationStatus: publicationStatus('publication_status').notNull().default('draft'),
    publicationStartDate: timestamptz('publication_start_date'),
    publicationEndDate: timestamptz('publication_end_date'),
    scopeMode: pageScopeMode('scope_mode').notNull().default('inherit'),
    minRole: minRole('min_role'),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    // An image used as a SEO image cannot be deleted. It must be public, which core enforces.
    seoImageId: uuid('seo_image_id').references(() => images.id, { onDelete: 'restrict' }),
    version: integer('version').notNull().default(1),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
  },
  (table) => [
    // Siblings have distinct slugs, and root pages (no parent) count as siblings of each other.
    unique('pages_parent_id_slug_unique').on(table.parentId, table.slug).nullsNotDistinct(),
    check('pages_position_non_negative', sql`${table.position} >= 0`),
    check('pages_version_positive', sql`${table.version} > 0`),
    check(
      'pages_publication_dates_ordered',
      sql`${table.publicationStartDate} IS NULL OR ${table.publicationEndDate} IS NULL OR ${table.publicationEndDate} > ${table.publicationStartDate}`,
    ),
    // A root page's path is its slug. The home page is the root page with an empty slug, and the
    // unique path keeps it alone.
    check(
      'pages_root_path_is_slug',
      sql`${table.parentId} IS NOT NULL OR ${table.path} = ${table.slug}`,
    ),
    check('pages_empty_slug_only_at_root', sql`${table.slug} <> '' OR ${table.parentId} IS NULL`),
    index('pages_parent_id_idx').on(table.parentId),
    index('pages_seo_image_id_idx').on(table.seoImageId),
  ],
);

/**
 * The own scopes of a page whose `scope_mode` is `own`. A scope in use cannot be deleted: the
 * administration lists what blocks it.
 */
export const pageScopes = pgTable(
  'page_scopes',
  {
    pageId: uuid('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    scopeId: uuid('scope_id')
      .notNull()
      .references(() => scopes.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.pageId, table.scopeId] }),
    index('page_scopes_scope_id_idx').on(table.scopeId),
  ],
);

/**
 * An old path of a page. A request on `from_path` is redirected to the page's current path, so
 * renaming a page twice never builds a chain. Deleting the page deletes its redirects.
 */
export const redirects = pgTable(
  'redirects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromPath: text('from_path').notNull().unique(),
    pageId: uuid('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [index('redirects_page_id_idx').on(table.pageId)],
);
