// Plays: animated basketball plays (players, ball, steps and branches over time) drawn in the
// administration and shown on the public site through the `play` layout block. The document
// itself is `data`; the rules (rights, visibility) are in `packages/core/plays`, and the shape of
// the document is the engine's (`packages/core/plays/engine`). This file only stores them.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { minRole, scopes } from './access';
import { user } from './auth';
import { publicationStatus } from './pages';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A play. `court` and `extent` are copied out of the document so lists can filter on them; the
 * document wins where they disagree. `schema_version` is the version of the document format the
 * row was written under. A play with no row in `play_scopes` has no scope and `min_role` is never null (`public` by
 * default), like a post. A play has no publication dates: it is shown when it is `published`.
 * `version` goes up with every save, so two people cannot overwrite each other silently.
 */
export const plays = pgTable(
  'plays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    court: text('court').notNull(),
    extent: text('extent').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    data: jsonb('data').notNull(),
    publicationStatus: publicationStatus('publication_status').notNull().default('draft'),
    minRole: minRole('min_role').notNull().default('public'),
    version: integer('version').notNull().default(1),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
    updatedAt: timestamptz('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check('plays_version_positive', sql`${table.version} > 0`),
    check('plays_schema_version_positive', sql`${table.schemaVersion} > 0`),
    check('plays_court_valid', sql`${table.court} IN ('fiba', 'nba')`),
    check('plays_extent_valid', sql`${table.extent} IN ('full', 'half')`),
    check('plays_title_not_blank', sql`char_length(btrim(${table.title})) > 0`),
    // The library: most recently changed first, then by id for a stable order.
    index('plays_library_idx').on(table.updatedAt.desc(), table.id),
  ],
);

/** The scopes of a play. A scope in use cannot be deleted; deleting a play frees them. */
export const playScopes = pgTable(
  'play_scopes',
  {
    playId: uuid('play_id')
      .notNull()
      .references(() => plays.id, { onDelete: 'cascade' }),
    scopeId: uuid('scope_id')
      .notNull()
      .references(() => scopes.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.playId, table.scopeId] }),
    index('play_scopes_scope_id_idx').on(table.scopeId),
  ],
);
