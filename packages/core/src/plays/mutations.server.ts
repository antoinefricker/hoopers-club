// Writes of the plays: create, update, duplicate and delete (Drizzle). Updating a play locks its
// row first, so two saves of the same play cannot both pass the version check.
import { type Database, schema } from '@hoopers-club/db';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation } from '../access/errors';
import type { Executor } from '../access/queries.server';
import { sameScopes } from '../access/rules';
import type { Actor } from '../access/types';
import { MAX_TITLE_LENGTH } from '../pages/schemas';
import { PlayError } from './errors';
import { recordOf, toPlayRecord } from './queries.server';
import {
  canChangePlayMinRole,
  canChangePlayScope,
  canCreatePlay,
  canDeleteOwnDraft,
  canDeletePlay,
  canEditPlay,
  canPublishPlay,
  canSetPlayMinRole,
  type PlayDecision,
} from './rules';
import {
  documentColumns,
  documentIssues,
  normalizeDocument,
  parsePlayInput,
  parseUpdatePlayInput,
  PLAY_SCHEMA_VERSION,
} from './schemas';
import type { PlayRecord } from './types';

const { plays, playScopes } = schema;

/** Replaces the scopes of a play. */
async function writePlayScopes(tx: Executor, playId: string, scopeIds: readonly string[]) {
  await tx.delete(playScopes).where(eq(playScopes.playId, playId));
  if (scopeIds.length > 0) {
    await tx.insert(playScopes).values(scopeIds.map((scopeId) => ({ playId, scopeId })));
  }
}

/** A database, or a transaction of one: both can open a (nested) transaction. */
type Transactional = Executor & Pick<Database, 'transaction'>;

/** A refusal of the rules, as the error the web app maps to a message. */
function requireAllowed(decision: PlayDecision) {
  if (!decision.allowed) throw new PlayError('forbidden', decision.reason);
}

/** A play with issues is kept as a draft, but never shown to readers. */
function requirePublishable(status: string, data: PlayRecord['data']) {
  if (status === 'published' && documentIssues(data).length > 0) {
    throw new PlayError('document_has_issues');
  }
}

/** Maps a database refusal that a bad id in the input can cause. */
function mapInputFailure(error: unknown): never {
  if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new PlayError('invalid_input');
  throw error;
}

/**
 * Creates a play. The person needs the edit right on its scope (a global role for no scope); a
 * status other than `draft` needs `manager`, and the minimum role goes up to the person's own.
 */
export async function createPlay(
  db: Transactional,
  actor: Actor,
  rawInput: unknown,
): Promise<PlayRecord> {
  const input = parsePlayInput(rawInput);
  const subject = { scopeIds: input.scopeIds };
  requireAllowed(canCreatePlay(actor, subject));
  if (input.publicationStatus !== 'draft') requireAllowed(canPublishPlay(actor, subject));
  requireAllowed(canSetPlayMinRole(actor, subject, input.minRole));

  const id = crypto.randomUUID();
  const data = normalizeDocument(input.data, id, input.title);
  requirePublishable(input.publicationStatus, data);

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(plays)
        .values({
          id,
          title: input.title,
          ...documentColumns(data),
          schemaVersion: PLAY_SCHEMA_VERSION,
          data,
          publicationStatus: input.publicationStatus,
          minRole: input.minRole,
          createdBy: actor.userId,
        })
        .returning();
      await writePlayScopes(tx, id, input.scopeIds);
      return toPlayRecord(row!, input.scopeIds);
    });
  } catch (error) {
    return mapInputFailure(error);
  }
}

/**
 * Saves a play. Its version must be the one that was loaded (`conflict` otherwise, nothing
 * changed). Each field that changes goes through its rule: the status needs `manager`, the scope
 * needs `manager` and a scope the person holds, and the minimum role is capped at the person's
 * own, both the old one and the new one.
 */
export async function updatePlay(
  db: Transactional,
  actor: Actor,
  playId: string,
  rawInput: unknown,
): Promise<PlayRecord> {
  const input = parseUpdatePlayInput(rawInput);
  if (!z.uuid().safeParse(playId).success) throw new PlayError('not_found');

  return db.transaction(async (tx) => {
    // The row is locked until the end: a second save waits, then sees the new version.
    const [found] = await tx.select().from(plays).where(eq(plays.id, playId)).for('update');
    if (!found) throw new PlayError('not_found');
    const play = await recordOf(tx, found);

    const currentSubject = { scopeIds: play.scopeIds };
    const nextSubject = { scopeIds: input.scopeIds };
    requireAllowed(canEditPlay(actor, currentSubject));
    if (play.version !== input.expectedVersion) throw new PlayError('conflict');

    if (input.publicationStatus !== play.publicationStatus) {
      requireAllowed(canPublishPlay(actor, currentSubject));
    }
    const scopeChanged = !sameScopes(input.scopeIds, play.scopeIds);
    if (scopeChanged) {
      requireAllowed(canChangePlayScope(actor, currentSubject, nextSubject));
    }
    requireAllowed(canChangePlayMinRole(actor, nextSubject, play.minRole, input.minRole));

    const data = normalizeDocument(input.data, play.id, input.title);
    requirePublishable(input.publicationStatus, data);

    try {
      const [row] = await tx
        .update(plays)
        .set({
          title: input.title,
          ...documentColumns(data),
          schemaVersion: PLAY_SCHEMA_VERSION,
          data,
          publicationStatus: input.publicationStatus,
          minRole: input.minRole,
          version: play.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(plays.id, play.id))
        .returning();
      if (scopeChanged) await writePlayScopes(tx, play.id, input.scopeIds);
      return toPlayRecord(row!, input.scopeIds);
    } catch (error) {
      return mapInputFailure(error);
    }
  });
}

/** The suffix of the title of a copy. */
const COPY_SUFFIX = ' (copie)';

/**
 * Copies a play as a draft of the same scope and audience, with a new id and the person as its
 * author. The person needs the edit right on the scope of the original.
 */
export async function duplicatePlay(
  db: Transactional,
  actor: Actor,
  playId: string,
): Promise<PlayRecord> {
  if (!z.uuid().safeParse(playId).success) throw new PlayError('not_found');
  const [found] = await db.select().from(plays).where(eq(plays.id, playId));
  if (!found) throw new PlayError('not_found');
  const original = await recordOf(db, found);

  requireAllowed(canEditPlay(actor, { scopeIds: original.scopeIds }));
  const title = (
    original.title.slice(0, MAX_TITLE_LENGTH - COPY_SUFFIX.length) + COPY_SUFFIX
  ).trim();
  return createPlay(db, actor, {
    title,
    publicationStatus: 'draft',
    scopeIds: original.scopeIds,
    minRole: original.minRole,
    data: original.data,
  });
}

/**
 * Deletes a play. A `manager` of its scope may; an editor only deletes their own draft. A layout
 * block that showed it keeps its row and shows nothing.
 */
export async function deletePlay(db: Transactional, actor: Actor, playId: string): Promise<void> {
  if (!z.uuid().safeParse(playId).success) throw new PlayError('not_found');

  await db.transaction(async (tx) => {
    const [found] = await tx.select().from(plays).where(eq(plays.id, playId)).for('update');
    if (!found) throw new PlayError('not_found');
    const play = await recordOf(tx, found);

    const subject = { scopeIds: play.scopeIds };
    const asManager = canDeletePlay(actor, subject);
    if (!asManager.allowed && !canDeleteOwnDraft(actor, subject, play).allowed) {
      requireAllowed(asManager);
    }
    await tx.delete(plays).where(eq(plays.id, play.id));
  });
}
