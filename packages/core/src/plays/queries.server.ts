// Reads of the plays (Drizzle). `listPublishedPlaysForViewer` and `getPlayForViewer` decide what a
// reader may see; the others serve the administration.
import { schema } from '@hoopers-club/db';
import { and, asc, count, desc, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { DEFAULT_PAGE_SIZE, type Executor, likePattern } from '../access/queries.server';
import { atLeast, effectiveRole } from '../access/rules';
import type { Actor, Role } from '../access/types';
import type { PublicationStatus } from '../pages/types';
import { rolesAtOrBelow } from '../posts/rules';
import type { Play } from './engine';
import { PlayError } from './errors';
import {
  canChangePlayScope,
  canCreatePlay,
  canDeleteOwnDraft,
  canDeletePlay,
  canEditPlay,
  canPublishPlay,
  canViewPublishedPlay,
  viewerReach,
} from './rules';
import { documentIssues } from './schemas';
import type {
  EditablePlay,
  PlayChoices,
  PlayListItem,
  PlayRecord,
  PlaysPage,
  ScopeOption,
  ViewPlay,
} from './types';

const { plays, playScopes, scopes } = schema;

/** The plays of one page of the administration (the default page size of the lists). */
export const ADMIN_PAGE_SIZE = DEFAULT_PAGE_SIZE;

/**
 * A database row as the module sees it, with its scopes (the `play_scopes` rows). The database
 * only accepts the known values.
 */
export function toPlayRecord(row: typeof plays.$inferSelect, scopeIds: string[]): PlayRecord {
  return {
    id: row.id,
    title: row.title,
    court: row.court as PlayRecord['court'],
    extent: row.extent as PlayRecord['extent'],
    schemaVersion: row.schemaVersion,
    data: row.data as Play,
    publicationStatus: row.publicationStatus as PublicationStatus,
    scopeIds,
    minRole: row.minRole as Role,
    version: row.version,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** The scopes of each of the plays, by play id, ordered by label. */
async function scopesOfPlays(db: Executor, playIds: string[]): Promise<Map<string, ScopeOption[]>> {
  const byPlay = new Map<string, ScopeOption[]>();
  if (playIds.length === 0) return byPlay;
  const links = await db
    .select({ playId: playScopes.playId, id: scopes.id, label: scopes.label })
    .from(playScopes)
    .innerJoin(scopes, eq(playScopes.scopeId, scopes.id))
    .where(inArray(playScopes.playId, playIds))
    .orderBy(asc(scopes.label), asc(scopes.id));
  for (const { playId, id, label } of links) {
    byPlay.set(playId, [...(byPlay.get(playId) ?? []), { id, label }]);
  }
  return byPlay;
}

/** A play row with its scopes, as the module sees it. */
export async function recordOf(db: Executor, row: typeof plays.$inferSelect): Promise<PlayRecord> {
  const found = (await scopesOfPlays(db, [row.id])).get(row.id) ?? [];
  return toPlayRecord(
    row,
    found.map((scope) => scope.id),
  );
}

/** The page number of a request: a positive integer, else the first page. */
function pageNumber(page: number | undefined): number {
  return Number.isInteger(page) && page! >= 1 ? page! : 1;
}

// ---- Visibility ----------------------------------------------------------------------------

/**
 * The SQL condition for the plays a reader may see: published, with a minimum role the reader
 * reaches on the scope of the play. It says the same as `canViewPublishedPlay`, in SQL, so
 * pagination and totals only count what the reader can see.
 */
export function visibleTo(viewer: Actor | null): SQL {
  const reach = viewerReach(viewer);
  const audience = or(
    inArray(plays.minRole, rolesAtOrBelow(reach.globalRole)),
    ...reach.scopes.map(({ scopeId, role }) =>
      and(
        sql`exists (select 1 from ${playScopes} where ${playScopes.playId} = ${plays.id} and ${playScopes.scopeId} = ${scopeId})`,
        inArray(plays.minRole, rolesAtOrBelow(role)),
      ),
    ),
  )!;
  return and(eq(plays.publicationStatus, 'published'), audience)!;
}

/** The plays the actor can edit: all of them with a global editor role, else those of their scopes. */
function editableBy(actor: Actor): SQL | null | undefined {
  if (atLeast(effectiveRole(actor.assignments, null), 'editor')) return undefined;
  const scopeIds = [
    ...new Set(
      actor.assignments
        .filter((assignment) => assignment.scopeId !== null)
        .filter((assignment) => atLeast(assignment.role, 'editor'))
        .map((assignment) => assignment.scopeId!),
    ),
  ];
  return scopeIds.length === 0
    ? null
    : sql`exists (select 1 from ${playScopes} where ${playScopes.playId} = ${plays.id} and ${inArray(playScopes.scopeId, scopeIds)})`;
}

// ---- Administration --------------------------------------------------------------------------

export type ListPlaysForAdminOptions = {
  /** Matches the title, partially and whatever the case. */
  query?: string;
  status?: PublicationStatus;
  /** A scope id, or `global` for the plays with no scope. */
  scope?: string;
  page?: number;
};

/**
 * The plays the actor can edit, the most recently changed first, with what the list needs to show
 * and to offer. Plays they cannot edit are left out, and so are they from the total.
 */
export async function listPlaysForAdmin(
  db: Executor,
  actor: Actor,
  options: ListPlaysForAdminOptions = {},
): Promise<PlaysPage> {
  const pageSize = ADMIN_PAGE_SIZE;
  const page = pageNumber(options.page);
  const editable = editableBy(actor);
  if (editable === null) return { plays: [], total: 0, page, pageSize };

  const text = options.query?.trim();
  const where = and(
    editable,
    text ? ilike(plays.title, likePattern(text)) : undefined,
    options.status ? eq(plays.publicationStatus, options.status) : undefined,
    options.scope === 'global'
      ? sql`not exists (select 1 from ${playScopes} where ${playScopes.playId} = ${plays.id})`
      : options.scope && z.uuid().safeParse(options.scope).success
        ? sql`exists (select 1 from ${playScopes} where ${playScopes.playId} = ${plays.id} and ${playScopes.scopeId} = ${options.scope})`
        : undefined,
  );

  const [counted] = await db.select({ total: count() }).from(plays).where(where);
  const rows = await db
    .select({
      id: plays.id,
      title: plays.title,
      court: plays.court,
      extent: plays.extent,
      publicationStatus: plays.publicationStatus,
      minRole: plays.minRole,
      createdBy: plays.createdBy,
      updatedAt: plays.updatedAt,
    })
    .from(plays)
    .where(where)
    .orderBy(desc(plays.updatedAt), asc(plays.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const scopesOf = await scopesOfPlays(
    db,
    rows.map((row) => row.id),
  );
  const items: PlayListItem[] = rows.map((row) => {
    const ownScopes = scopesOf.get(row.id) ?? [];
    const subject = { scopeIds: ownScopes.map((scope) => scope.id) };
    const node = {
      createdBy: row.createdBy,
      publicationStatus: row.publicationStatus as PublicationStatus,
    };
    return {
      id: row.id,
      title: row.title,
      court: row.court as PlayListItem['court'],
      extent: row.extent as PlayListItem['extent'],
      publicationStatus: node.publicationStatus,
      scopes: ownScopes,
      minRole: row.minRole as Role,
      updatedAt: row.updatedAt,
      canPublish: canPublishPlay(actor, subject).allowed,
      canDelete:
        canDeletePlay(actor, subject).allowed || canDeleteOwnDraft(actor, subject, node).allowed,
    };
  });
  return { plays: items, total: counted?.total ?? 0, page, pageSize };
}

/** The scopes the actor may choose for a play: the ones they hold `editor` on. */
async function scopeOptionsFor(db: Executor, actor: Actor): Promise<ScopeOption[]> {
  const rows = await db
    .select({ id: scopes.id, label: scopes.label })
    .from(scopes)
    .orderBy(asc(scopes.label), asc(scopes.id));
  return rows.filter((scope) => canCreatePlay(actor, { scopeIds: [scope.id] }).allowed);
}

/** The choices of the play form, for a new play. */
export async function getNewPlayChoices(db: Executor, actor: Actor): Promise<PlayChoices> {
  const scopeOptions = await scopeOptionsFor(db, actor);
  return {
    scopeOptions,
    canBeUnscoped: canCreatePlay(actor, { scopeIds: [] }).allowed,
    canPublish:
      canPublishPlay(actor, { scopeIds: [] }).allowed ||
      scopeOptions.some((scope) => canPublishPlay(actor, { scopeIds: [scope.id] }).allowed),
  };
}

/**
 * A play for the editor: the record, what the actor may choose and do, and the issues the engine
 * finds in the document. Null when the play does not exist (or the id is not an id); refused with
 * `forbidden` when the actor cannot edit it.
 */
export async function getPlayForEditing(
  db: Executor,
  actor: Actor,
  playId: string,
): Promise<EditablePlay | null> {
  if (!z.uuid().safeParse(playId).success) return null;
  const [row] = await db.select().from(plays).where(eq(plays.id, playId));
  if (!row) return null;
  const play = await recordOf(db, row);
  const subject = { scopeIds: play.scopeIds };
  const edit = canEditPlay(actor, subject);
  if (!edit.allowed) throw new PlayError('forbidden', edit.reason);

  const choices = await getNewPlayChoices(db, actor);
  return {
    ...play,
    ...choices,
    canPublish: canPublishPlay(actor, subject).allowed,
    canDelete:
      canDeletePlay(actor, subject).allowed || canDeleteOwnDraft(actor, subject, play).allowed,
    canChangeScope: canChangePlayScope(actor, subject, subject).allowed,
    issues: documentIssues(play.data),
  };
}

/** One play as a reader gets it. Null when it does not exist, is not published or is out of reach. */
export async function getPlayForViewer(
  db: Executor,
  viewer: Actor | null,
  playId: string,
): Promise<ViewPlay | null> {
  if (!z.uuid().safeParse(playId).success) return null;
  const [row] = await db.select().from(plays).where(eq(plays.id, playId));
  if (!row) return null;
  const play = await recordOf(db, row);
  if (!canViewPublishedPlay(viewer, play)) return null;
  return { id: play.id, title: play.title, play: play.data };
}

/** The ids and titles of the published plays a reader may see, by title: for pickers. */
export async function listPublishedPlaysForViewer(
  db: Executor,
  viewer: Actor | null,
): Promise<{ id: string; title: string }[]> {
  return db
    .select({ id: plays.id, title: plays.title })
    .from(plays)
    .where(visibleTo(viewer))
    .orderBy(asc(plays.title), asc(plays.id));
}
