// The media library: one row per uploaded image. The files themselves live in object storage
// (see `packages/core/media`); the key of every file is derived from the image id.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { minRole, scopes } from './access';
import { user } from './auth';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * An image of the library. The width, height and size describe the stored original (re-encoded
 * on upload). It is public when `min_role` is `public`, which also decides its bucket.
 */
export const images = pgTable(
  'images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // The name of the uploaded file, kept for display only and never used in a storage key.
    filename: text('filename').notNull(),
    altText: text('alt_text').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    minRole: minRole('min_role').notNull().default('viewer'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'images_mime_type_allowed',
      sql`${table.mimeType} IN ('image/jpeg', 'image/png', 'image/webp')`,
    ),
    check('images_size_bytes_positive', sql`${table.sizeBytes} > 0`),
    check('images_width_positive', sql`${table.width} > 0`),
    check('images_height_positive', sql`${table.height} > 0`),
    index('images_created_at_idx').on(table.createdAt),
  ],
);

/** The scopes of an image. A scope in use cannot be deleted; deleting an image frees them. */
export const imageScopes = pgTable(
  'image_scopes',
  {
    imageId: uuid('image_id')
      .notNull()
      .references(() => images.id, { onDelete: 'cascade' }),
    scopeId: uuid('scope_id')
      .notNull()
      .references(() => scopes.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.imageId, table.scopeId] }),
    index('image_scopes_scope_id_idx').on(table.scopeId),
  ],
);
