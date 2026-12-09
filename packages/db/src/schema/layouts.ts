// Layouts: the ordered blocks that a page or a post carries. The block types and their data are
// defined in `packages/core/layouts`; this file only stores them.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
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
import { images } from './media';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** The kinds of content that carry a layout. Exported for the later content tables. */
export const layoutContentType = pgEnum('layout_content_type', ['page', 'post']);

/**
 * A layout. `version` goes up with every save, so two people editing the same layout cannot
 * overwrite each other without noticing.
 */
export const layouts = pgTable(
  'layouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contentType: layoutContentType('content_type').notNull(),
    version: integer('version').notNull().default(1),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
  },
  (table) => [check('layouts_version_positive', sql`${table.version} > 0`)],
);

/**
 * One block of a layout. A whole layout is rewritten in one transaction, so the position is not
 * unique: it only orders the blocks. `data` depends on `type` and is validated by the registry
 * in `packages/core/layouts`.
 */
export const layoutBlocks = pgTable(
  'layout_blocks',
  {
    // May be given by the caller, since the editor creates the ids of new blocks.
    id: uuid('id').primaryKey().defaultRandom(),
    layoutId: uuid('layout_id')
      .notNull()
      .references(() => layouts.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    position: integer('position').notNull(),
    minRole: minRole('min_role').notNull().default('public'),
    data: jsonb('data').notNull().default({}),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check('layout_blocks_position_non_negative', sql`${table.position} >= 0`),
    index('layout_blocks_layout_id_position_idx').on(table.layoutId, table.position),
  ],
);

/**
 * The images a block uses, kept in step with the block's data when a layout is saved. The
 * `restrict` makes an image in use impossible to delete, and the index answers "where is this
 * image used".
 */
export const layoutBlockImages = pgTable(
  'layout_block_images',
  {
    blockId: uuid('block_id')
      .notNull()
      .references(() => layoutBlocks.id, { onDelete: 'cascade' }),
    imageId: uuid('image_id')
      .notNull()
      .references(() => images.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.blockId, table.imageId] }),
    index('layout_block_images_image_id_idx').on(table.imageId),
  ],
);

/**
 * The rules that say which block types may be added to a content type. They only add: a block
 * type may be added when at least one rule matches. A rule with no `scope_id` applies to every
 * content, one with a scope only to content in that scope. A rule with no `min_role_to_add`
 * applies to everyone who can edit, one with a role only to people whose role on the content is
 * at least that one. This is the role needed to add the block, not the one needed to see it.
 * A type that no rule matches keeps rendering in the blocks that already use it. The migration
 * enables the built-in types everywhere.
 */
export const layoutBlockTypes = pgTable(
  'layout_block_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contentType: layoutContentType('content_type').notNull(),
    blockType: text('block_type').notNull(),
    // A scope in use cannot be deleted: the administration lists what blocks it.
    scopeId: uuid('scope_id').references(() => scopes.id, { onDelete: 'restrict' }),
    minRoleToAdd: minRole('min_role_to_add'),
  },
  (table) => [
    // The same rule is given once, whether or not its scope and its role are set.
    unique('layout_block_types_rule_unique')
      .on(table.contentType, table.blockType, table.scopeId, table.minRoleToAdd)
      .nullsNotDistinct(),
    // Only people who can edit add blocks, so a lower role would make a rule that never matches.
    check(
      'layout_block_types_min_role_to_add_can_edit',
      sql`${table.minRoleToAdd} IS NULL OR ${table.minRoleToAdd} IN ('editor', 'manager', 'admin')`,
    ),
    index('layout_block_types_scope_id_idx').on(table.scopeId),
  ],
);
