// The two menus of the public site and their items. The rules (two levels, what a viewer sees)
// are in `packages/core/menus`; this file only stores them.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { pages } from './pages';
import { posts } from './posts';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * What an item points to: nothing (a heading), a page, a post, an external URL or a built-in
 * route.
 */
export const menuTargetType = pgEnum('menu_target_type', ['none', 'page', 'post', 'url', 'route']);

/**
 * A menu. There are exactly two, `main` and `footer`, inserted by the migration, so the table
 * never needs a way to create one. `version` goes up with every save, so two people cannot
 * overwrite each other silently.
 */
export const menus = pgTable(
  'menus',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull().unique(),
    version: integer('version').notNull().default(1),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  },
  (table) => [
    check('menus_key_known', sql`${table.key} IN ('main', 'footer')`),
    check('menus_version_positive', sql`${table.version} > 0`),
  ],
);

/**
 * An item of a menu: a root item or the child of a root item (two levels, checked by core). It
 * has at most one target, held in the column of its type. A page that is deleted leaves the item
 * with a null `page_id` and the type `page`, which is how a broken link is recognised. The
 * positions are checked by core and not by a unique index: a save moves several siblings at once.
 */
export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    menuId: uuid('menu_id')
      .notNull()
      .references(() => menus.id, { onDelete: 'cascade' }),
    // Deleting a parent deletes its children.
    parentId: uuid('parent_id').references((): AnyPgColumn => menuItems.id, {
      onDelete: 'cascade',
    }),
    position: integer('position').notNull(),
    label: text('label').notNull(),
    targetType: menuTargetType('target_type').notNull().default('none'),
    pageId: uuid('page_id').references(() => pages.id, { onDelete: 'set null' }),
    // Like a page: a post that is deleted leaves a null `post_id` and the type `post`.
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
    url: text('url'),
    // One of the built-in routes of core.
    route: text('route'),
  },
  (table) => [
    index('menu_items_menu_id_idx').on(table.menuId),
    index('menu_items_parent_id_idx').on(table.parentId),
    index('menu_items_page_id_idx').on(table.pageId),
    index('menu_items_post_id_idx').on(table.postId),
    check('menu_items_position_non_negative', sql`${table.position} >= 0`),
    check('menu_items_label_length', sql`char_length(${table.label}) BETWEEN 1 AND 60`),
    // A column is filled only for its own type. The page is the exception: it becomes null when
    // the page is deleted, and the type stays.
    check(
      'menu_items_page_id_matches_type',
      sql`${table.pageId} IS NULL OR ${table.targetType} = 'page'`,
    ),
    // Compared as text: the enum value `post` is added by the same migration, and Postgres does
    // not allow a new enum value to be used before that migration commits.
    check(
      'menu_items_post_id_matches_type',
      sql`${table.postId} IS NULL OR ${table.targetType}::text = 'post'`,
    ),
    check(
      'menu_items_url_matches_type',
      sql`(${table.targetType} = 'url') = (${table.url} IS NOT NULL)`,
    ),
    check(
      'menu_items_route_matches_type',
      sql`(${table.targetType} = 'route') = (${table.route} IS NOT NULL)`,
    ),
    check(
      'menu_items_route_known',
      sql`${table.route} IS NULL OR ${table.route} IN ('login', 'account', 'blog')`,
    ),
    check(
      'menu_items_url_web_address',
      sql`${table.url} IS NULL OR (${table.url} ~ '^https?://' AND char_length(${table.url}) <= 2048)`,
    ),
  ],
);
