// Writes of the layouts: create, save and delete (Drizzle). The functions take a database or a
// transaction, so a page or a post can use them inside its own transaction.
//
// A layout is saved whole, in one transaction, from the version the editor loaded. That keeps a
// reorder atomic, lets validation see every block, and turns two people saving at once into one
// save and one `conflict` instead of a silent overwrite.
import { isDeepStrictEqual } from 'node:util';

import { type Database, schema } from '@hoopers-club/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation, UNIQUE_VIOLATION } from '../access/errors';
import type { Executor } from '../access/queries.server';
import type { Actor, Role } from '../access/types';
import { ROLES } from '../access/types';
import { getImagesByIds } from '../media/queries.server';
import { canViewImage, imageUsableIn } from '../media/rules';
import { MAX_BLOCKS } from './constants';
import { LayoutError } from './errors';
import { getLayoutForEditing } from './queries.server';
import { type BlockRegistry, blockRegistry } from './registry';
import {
  allowedBlockTypes,
  canEditLayout,
  canManageBlockTypeRules,
  canSetBlockMinRole,
  imageFitsBlock,
  isBlockLocked,
  type LayoutDecision,
} from './rules';
import {
  type BlockTypeRuleInput,
  CONTENT_TYPES,
  type ContentType,
  type EditableLayout,
  type LayoutSubject,
  type SaveLayoutInput,
} from './types';

const { layouts, layoutBlocks, layoutBlockImages, layoutBlockTypes } = schema;

/** A database, or a transaction of one: both can open a (nested) transaction. */
type Transactional = Executor & Pick<Database, 'transaction'>;

function requireAllowed(decision: LayoutDecision) {
  if (!decision.allowed) throw new LayoutError('forbidden', decision.reason);
}

/** Creates an empty layout, at version 1, for a page or a post. */
export async function createLayout(
  db: Executor,
  actor: Actor,
  subject: LayoutSubject,
  contentType: ContentType,
  registry: BlockRegistry = blockRegistry,
): Promise<EditableLayout> {
  requireAllowed(canEditLayout(actor, subject));
  if (!(CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new LayoutError('invalid_block_data');
  }

  const [row] = await db
    .insert(layouts)
    .values({ contentType, createdBy: actor.userId })
    .returning({ id: layouts.id });
  return (await getLayoutForEditing(db, actor, row!.id, subject, registry))!;
}

/** Deletes a layout with its blocks and their image links. The images stay in the library. */
export async function deleteLayout(
  db: Executor,
  actor: Actor,
  layoutId: string,
  subject: LayoutSubject,
): Promise<void> {
  requireAllowed(canEditLayout(actor, subject));
  if (!z.uuid().safeParse(layoutId).success) throw new LayoutError('not_found');

  const deleted = await db
    .delete(layouts)
    .where(eq(layouts.id, layoutId))
    .returning({ id: layouts.id });
  if (deleted.length === 0) throw new LayoutError('not_found');
}

type Row = typeof layoutBlocks.$inferSelect;

/** An entry of a save that carries content, once its type, data and role are checked. */
type Planned = {
  id: string;
  type: string;
  minRole: Role;
  data: unknown;
  imageIds: string[];
  existing: Row | undefined;
};

/**
 * Saves the blocks of a layout. In one transaction, with the layout row locked first:
 *
 * 1. the actor may edit it, and `expectedVersion` is the stored version (`conflict` otherwise);
 * 2. there are at most 50 blocks, with distinct ids that no other layout uses;
 * 3. every entry with content has a registered type that the rules let the actor add (a block that
 *    already has that type is exempt), valid data and a role at or below the actor's;
 * 4. every image of a gallery exists, may be viewed by the actor and fits the block;
 * 5. a block that is locked for the actor (above their role, or of an unregistered type) is sent
 *    back as a `locked` entry, never with content, and none is left out.
 *
 * Then it writes the blocks (positions follow the order given), keeps the image links in step
 * with the data, and moves the version up by one. Locked blocks keep their stored content.
 */
export async function saveLayout(
  db: Transactional,
  actor: Actor,
  layoutId: string,
  subject: LayoutSubject,
  input: SaveLayoutInput,
  registry: BlockRegistry = blockRegistry,
): Promise<EditableLayout> {
  return db.transaction(async (tx) => {
    if (!z.uuid().safeParse(layoutId).success) throw new LayoutError('not_found');
    const [layout] = await tx.select().from(layouts).where(eq(layouts.id, layoutId)).for('update');
    if (!layout) throw new LayoutError('not_found');

    requireAllowed(canEditLayout(actor, subject));
    if (layout.version !== input.expectedVersion) throw new LayoutError('conflict');

    const { blocks } = input;
    if (blocks.length > MAX_BLOCKS) throw new LayoutError('too_many_blocks');
    const ids = blocks.map((block) => block.id);
    if (new Set(ids).size !== ids.length) throw new LayoutError('duplicate_block_id');

    const stored = new Map(
      (await tx.select().from(layoutBlocks).where(eq(layoutBlocks.layoutId, layout.id))).map(
        (row) => [row.id, row],
      ),
    );
    const isLocked = (row: Row) => !registry.get(row.type) || isBlockLocked(actor, subject, row);

    // Which types the actor may add is only looked up when a block needs it.
    let allowed: Set<string> | undefined;
    const mayAdd = async (type: string) => {
      allowed ??= new Set(
        allowedBlockTypes(
          await tx
            .select({
              blockType: layoutBlockTypes.blockType,
              scopeId: layoutBlockTypes.scopeId,
              minRoleToAdd: layoutBlockTypes.minRoleToAdd,
            })
            .from(layoutBlockTypes)
            .where(eq(layoutBlockTypes.contentType, layout.contentType)),
          actor,
          subject,
        ),
      );
      return allowed.has(type);
    };

    const planned: (Planned | { id: string; locked: true; existing: Row })[] = [];
    for (const entry of blocks) {
      if (!z.uuid().safeParse(entry.id).success) throw new LayoutError('invalid_block_data');
      const existing = stored.get(entry.id);

      if ('locked' in entry) {
        if (!existing || !isLocked(existing)) throw new LayoutError('locked_block');
        planned.push({ id: entry.id, locked: true, existing });
        continue;
      }

      // Content sent for a block the actor may not touch would overwrite what they cannot see.
      if (existing && isLocked(existing)) throw new LayoutError('locked_block');

      const definition = registry.get(entry.type);
      if (!definition) throw new LayoutError('unknown_block_type');
      if (!ROLES.includes(entry.minRole)) throw new LayoutError('invalid_block_data');
      const data = definition.dataSchema.safeParse(entry.data);
      if (!data.success) throw new LayoutError('invalid_block_data');
      requireAllowed(canSetBlockMinRole(actor, subject, entry.minRole));
      if (existing?.type !== entry.type && !(await mayAdd(entry.type))) {
        throw new LayoutError('block_type_disabled');
      }

      planned.push({
        id: entry.id,
        type: entry.type,
        minRole: entry.minRole,
        data: data.data,
        imageIds: definition.imageIds(data.data),
        existing,
      });
    }

    // A block the actor may see is removed by leaving it out; one they cannot see must stay.
    const kept = new Set(ids);
    for (const row of stored.values()) {
      if (isLocked(row) && !kept.has(row.id)) throw new LayoutError('locked_block');
    }

    const content = planned.filter((entry): entry is Planned => !('locked' in entry));
    const found = new Map(
      (
        await getImagesByIds(
          tx,
          content.flatMap((entry) => entry.imageIds),
        )
      ).map((image) => [image.id, image]),
    );
    for (const entry of content) {
      for (const imageId of entry.imageIds) {
        const image = found.get(imageId);
        if (!image || !canViewImage(actor, image) || !imageFitsBlock(image, entry.minRole)) {
          throw new LayoutError('image_not_allowed');
        }
        if (!imageUsableIn(image, subject.scopeIds)) throw new LayoutError('image_out_of_scope');
      }
    }

    // --- Writes: nothing above changed the database. ---
    const removed = [...stored.keys()].filter((id) => !kept.has(id));
    if (removed.length > 0) {
      await tx.delete(layoutBlocks).where(inArray(layoutBlocks.id, removed));
    }

    const changed: string[] = [];
    const inserts: (typeof layoutBlocks.$inferInsert)[] = [];
    const now = new Date();
    for (const [position, entry] of planned.entries()) {
      if ('locked' in entry) {
        if (entry.existing.position !== position) {
          await tx.update(layoutBlocks).set({ position }).where(eq(layoutBlocks.id, entry.id));
        }
        continue;
      }

      const row = entry.existing;
      if (!row) {
        inserts.push({
          id: entry.id,
          layoutId: layout.id,
          type: entry.type,
          position,
          minRole: entry.minRole,
          data: entry.data,
        });
        changed.push(entry.id);
        continue;
      }

      const contentChanged =
        row.type !== entry.type ||
        row.minRole !== entry.minRole ||
        !isDeepStrictEqual(row.data, entry.data);
      if (contentChanged || row.position !== position) {
        await tx
          .update(layoutBlocks)
          .set({
            type: entry.type,
            minRole: entry.minRole,
            data: entry.data,
            position,
            ...(contentChanged ? { updatedAt: now } : {}),
          })
          .where(and(eq(layoutBlocks.id, entry.id), eq(layoutBlocks.layoutId, layout.id)));
      }
      if (contentChanged) changed.push(entry.id);
    }

    if (inserts.length > 0) {
      try {
        await tx.insert(layoutBlocks).values(inserts);
      } catch (error) {
        // The id belongs to a block of another layout: never take it over.
        if (isConstraintViolation(error, UNIQUE_VIOLATION, 'layout_blocks_pkey')) {
          throw new LayoutError('duplicate_block_id');
        }
        throw error;
      }
    }

    if (changed.length > 0) {
      await tx.delete(layoutBlockImages).where(inArray(layoutBlockImages.blockId, changed));
      const links = content
        .filter((entry) => changed.includes(entry.id))
        .flatMap((entry) => entry.imageIds.map((imageId) => ({ blockId: entry.id, imageId })));
      if (links.length > 0) await tx.insert(layoutBlockImages).values(links);
    }

    await tx
      .update(layouts)
      .set({ version: sql`${layouts.version} + 1`, updatedAt: now })
      .where(eq(layouts.id, layout.id));

    return (await getLayoutForEditing(tx, actor, layout.id, subject, registry))!;
  });
}

/** The roles a rule can ask for to add a block: only people who can edit add blocks. */
const ROLES_TO_ADD: readonly Role[] = ['editor', 'manager', 'admin'];

/**
 * Adds a block type rule: the type may be added to the content type, optionally only on content in
 * one scope and only by people whose role there is at least `minRoleToAdd`. Only an admin may. The
 * type must be registered and the scope must exist (`invalid_rule`), and the same rule is given
 * once (`duplicate_rule`). Rules only add: this never takes a type away from anyone.
 */
export async function createBlockTypeRule(
  db: Executor,
  actor: Actor,
  input: BlockTypeRuleInput,
  registry: BlockRegistry = blockRegistry,
): Promise<{ id: string }> {
  requireAllowed(canManageBlockTypeRules(actor));
  if (
    !(CONTENT_TYPES as readonly string[]).includes(input.contentType) ||
    !registry.get(input.blockType) ||
    (input.minRoleToAdd !== null && !ROLES_TO_ADD.includes(input.minRoleToAdd)) ||
    (input.scopeId !== null && !z.uuid().safeParse(input.scopeId).success)
  ) {
    throw new LayoutError('invalid_rule');
  }

  try {
    const [row] = await db
      .insert(layoutBlockTypes)
      .values({
        contentType: input.contentType,
        blockType: input.blockType,
        scopeId: input.scopeId,
        minRoleToAdd: input.minRoleToAdd,
      })
      .returning({ id: layoutBlockTypes.id });
    return row!;
  } catch (error) {
    if (isConstraintViolation(error, UNIQUE_VIOLATION, 'layout_block_types_rule_unique')) {
      throw new LayoutError('duplicate_rule');
    }
    if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new LayoutError('invalid_rule');
    throw error;
  }
}

/**
 * Deletes a block type rule. Only an admin may. Blocks of that type that already exist keep
 * rendering and stay editable: a rule only decides who may add new ones.
 */
export async function deleteBlockTypeRule(
  db: Executor,
  actor: Actor,
  ruleId: string,
): Promise<void> {
  requireAllowed(canManageBlockTypeRules(actor));
  if (!z.uuid().safeParse(ruleId).success) throw new LayoutError('not_found');

  const deleted = await db
    .delete(layoutBlockTypes)
    .where(eq(layoutBlockTypes.id, ruleId))
    .returning({ id: layoutBlockTypes.id });
  if (deleted.length === 0) throw new LayoutError('not_found');
}
