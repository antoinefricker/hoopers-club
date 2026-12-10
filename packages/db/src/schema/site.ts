// The settings of the public site. One row, edited in the administration by an admin (see
// `packages/core/site`).
import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { images } from './media';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * The header of the public site. The primary key is fixed to 1 by a check, so a second row is
 * impossible, and the migration inserts the row, so there is always one to read. The two images
 * are references like the SEO image of a page: an image the header uses cannot be deleted, and
 * the module checks that it is public. There is no index on them: the table has one row.
 */
export const siteSettings = pgTable(
  'site_settings',
  {
    id: smallint('id').primaryKey().default(1),
    title: text('title').notNull(),
    // `#rrggbb` in lower case.
    headerColor: text('header_color').notNull(),
    // `#rrggbb` in lower case, or null: the text colour is then computed from `headerColor`.
    headerTextColor: text('header_text_color'),
    // The banner behind the header.
    headerImageId: uuid('header_image_id').references(() => images.id, { onDelete: 'restrict' }),
    // The logo next to the title.
    headerLogoId: uuid('header_logo_id').references(() => images.id, { onDelete: 'restrict' }),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  },
  (table) => [
    check('site_settings_singleton', sql`${table.id} = 1`),
    check('site_settings_title_length', sql`char_length(${table.title}) BETWEEN 1 AND 80`),
    check('site_settings_header_color_hex', sql`${table.headerColor} ~ '^#[0-9a-f]{6}$'`),
    check(
      'site_settings_header_text_color_hex',
      sql`${table.headerTextColor} IS NULL OR ${table.headerTextColor} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
);
