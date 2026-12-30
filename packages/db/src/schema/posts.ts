// Posts: chronological content, each carrying a layout, classified by categories and tags. The
// rules (rights, visibility, what a viewer sees in the feed) are in `packages/core/posts`; this
// file only stores them.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { minRole, scopes } from './access';
import { user } from './auth';
import { layouts } from './layouts';
import { images } from './media';
import { publicationStatus } from './pages';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A category: the kind of a post ("Communiqués"). The slug and the label are each unique, the
 * label whatever its case. A category in use cannot be deleted (see `post_categories`).
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    label: text('label').notNull(),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('categories_label_lower_unique').on(sql`lower(${table.label})`)],
);

/** A tag: a free topic. Same columns and constraints as a category. */
export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    label: text('label').notNull(),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('tags_label_lower_unique').on(sql`lower(${table.label})`)],
);

/**
 * A post. The publication date is `publication_start_date`, so a published post must have one.
 * A post with no row in `post_scopes` has no scope and `min_role` is never null (`public` by default): a post has
 * no parent to inherit from. `excerpt` is the optional summary of the feed; when it is empty the
 * feed shows a preview derived from the layout, which is never stored. `version` goes up with
 * every save, so two people cannot overwrite each other silently.
 */
export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // A layout belongs to one post; it cannot be deleted while the post exists.
    layoutId: uuid('layout_id')
      .notNull()
      .unique()
      .references(() => layouts.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    excerpt: text('excerpt'),
    publicationStatus: publicationStatus('publication_status').notNull().default('draft'),
    publicationStartDate: timestamptz('publication_start_date'),
    publicationEndDate: timestamptz('publication_end_date'),
    minRole: minRole('min_role').notNull().default('public'),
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
    check('posts_version_positive', sql`${table.version} > 0`),
    check(
      'posts_publication_dates_ordered',
      sql`${table.publicationStartDate} IS NULL OR ${table.publicationEndDate} IS NULL OR ${table.publicationEndDate} > ${table.publicationStartDate}`,
    ),
    // The feed is ordered by the start date, so a published post cannot go without one.
    check(
      'posts_published_has_start_date',
      sql`${table.publicationStatus} <> 'published' OR ${table.publicationStartDate} IS NOT NULL`,
    ),
    check(
      'posts_excerpt_length',
      sql`${table.excerpt} IS NULL OR char_length(${table.excerpt}) <= 300`,
    ),
    index('posts_seo_image_id_idx').on(table.seoImageId),
    // The feed: newest first, then by id for a stable order.
    index('posts_feed_idx').on(table.publicationStartDate.desc(), table.id),
  ],
);

/** The scopes of a post. A scope in use cannot be deleted; deleting a post frees them. */
export const postScopes = pgTable(
  'post_scopes',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    scopeId: uuid('scope_id')
      .notNull()
      .references(() => scopes.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.scopeId] }),
    index('post_scopes_scope_id_idx').on(table.scopeId),
  ],
);

/** The categories of a post. A category in use cannot be deleted; deleting a post frees them. */
export const postCategories = pgTable(
  'post_categories',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.categoryId] }),
    index('post_categories_category_id_idx').on(table.categoryId),
  ],
);

/** The tags of a post. Deleting a post or a tag removes the link. */
export const postTags = pgTable(
  'post_tags',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.tagId] }),
    index('post_tags_tag_id_idx').on(table.tagId),
  ],
);
