// Reads of the layouts (Drizzle). They check no write access: the caller applies `canEditLayout`
// before saving. What they do enforce is what each reader may receive: a viewer only gets the
// blocks their role allows, and an editor gets a placeholder, never the content, for a block above
// their role.
import { schema } from '@hoopers-club/db';
import { asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
import type { ImageStorage } from '../media/storage.server';
import { LayoutError } from './errors';
import { type BlockRegistry, blockRegistry } from './registry';
import { allowedBlockTypes, canManageBlockTypeRules, canViewBlock, isBlockLocked } from './rules';
import type {
  BlockTypeRuleSummary,
  ContentType,
  EditableLayout,
  LayoutSubject,
  LockedBlock,
  StoredBlock,
  ViewBlock,
} from './types';

const { layouts, layoutBlocks, layoutBlockTypes, scopes } = schema;

/** A layout row, or null. A malformed id is "not found", not a database error. */
async function findLayout(db: Executor, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db.select().from(layouts).where(eq(layouts.id, id));
  return row ?? null;
}

/** The blocks of a layout in display order. */
function blocksOf(db: Executor, layoutId: string) {
  return db
    .select()
    .from(layoutBlocks)
    .where(eq(layoutBlocks.layoutId, layoutId))
    .orderBy(asc(layoutBlocks.position), asc(layoutBlocks.id));
}

/**
 * A layout for the editor: its blocks in order, with a placeholder (and no content) for each one
 * above the actor's role or of a type that is not registered, and the block types the actor may
 * add, in registry order. Null when the layout does not exist.
 */
export async function getLayoutForEditing(
  db: Executor,
  actor: Actor,
  layoutId: string,
  subject: LayoutSubject,
  registry: BlockRegistry = blockRegistry,
): Promise<EditableLayout | null> {
  const layout = await findLayout(db, layoutId);
  if (!layout) return null;

  const blocks = (await blocksOf(db, layout.id)).map((row): StoredBlock | LockedBlock => {
    const locked = !registry.get(row.type) || isBlockLocked(actor, subject, row);
    return locked
      ? { id: row.id, type: row.type, minRole: row.minRole, locked: true }
      : { id: row.id, type: row.type, minRole: row.minRole, data: row.data };
  });

  return {
    id: layout.id,
    contentType: layout.contentType as ContentType,
    version: layout.version,
    blocks,
    allowedTypes: await allowedTypesFor(
      db,
      actor,
      layout.contentType as ContentType,
      subject,
      registry,
    ),
  };
}

/** The registered block types the actor may add to this content type, in registry order. */
async function allowedTypesFor(
  db: Executor,
  actor: Actor,
  contentType: ContentType,
  subject: LayoutSubject,
  registry: BlockRegistry,
): Promise<string[]> {
  const rules = await db
    .select({
      blockType: layoutBlockTypes.blockType,
      scopeId: layoutBlockTypes.scopeId,
      minRoleToAdd: layoutBlockTypes.minRoleToAdd,
    })
    .from(layoutBlockTypes)
    .where(eq(layoutBlockTypes.contentType, contentType));
  const allowed = new Set(allowedBlockTypes(rules, actor, subject));
  return registry.types().filter((type) => allowed.has(type));
}

/**
 * An empty layout for a form that creates its content: nothing is stored, so its `id` is empty and
 * its version is 1. The editor works on it like on any layout, and `createPage` (or `createPost`)
 * creates the real one when the form is saved.
 */
export async function getNewLayoutForEditing(
  db: Executor,
  actor: Actor,
  contentType: ContentType,
  subject: LayoutSubject,
  registry: BlockRegistry = blockRegistry,
): Promise<EditableLayout> {
  return {
    id: '',
    contentType,
    version: 1,
    blocks: [],
    allowedTypes: await allowedTypesFor(db, actor, contentType, subject, registry),
  };
}

/**
 * A layout as a viewer (a visitor when null) receives it: only the blocks their role on the
 * content allows, of a registered type and with valid data, each one resolved by its definition.
 * Hidden blocks are filtered out before anything is read from them, so their content never
 * leaves the server. Null when the layout does not exist.
 */
export async function getLayoutForViewer(
  db: Executor,
  storage: ImageStorage,
  viewer: Actor | null,
  layoutId: string,
  subject: LayoutSubject,
  registry: BlockRegistry = blockRegistry,
): Promise<ViewBlock[] | null> {
  const layout = await findLayout(db, layoutId);
  if (!layout) return null;

  const result: ViewBlock[] = [];
  for (const row of await blocksOf(db, layout.id)) {
    const definition = registry.get(row.type);
    if (!definition || !canViewBlock(viewer, subject, row)) continue;

    // Stored data is checked on the way out too: a corrupt block is left out, not rendered.
    const parsed = definition.dataSchema.safeParse(row.data);
    if (!parsed.success) continue;

    const data = definition.resolve
      ? await definition.resolve(parsed.data, { db, storage, viewer, subject })
      : parsed.data;
    result.push({ id: row.id, type: row.type, data });
  }
  return result;
}

/**
 * Every block type rule with the name of its scope, ordered by content type, block type, scope
 * (rules for every scope first) and role. Only an admin may read them.
 */
export async function listBlockTypeRules(
  db: Executor,
  actor: Actor,
  registry: BlockRegistry = blockRegistry,
): Promise<BlockTypeRuleSummary[]> {
  const decision = canManageBlockTypeRules(actor);
  if (!decision.allowed) throw new LayoutError('forbidden', decision.reason);

  const rows = await db
    .select({
      id: layoutBlockTypes.id,
      contentType: layoutBlockTypes.contentType,
      blockType: layoutBlockTypes.blockType,
      scopeId: layoutBlockTypes.scopeId,
      scopeLabel: scopes.label,
      minRoleToAdd: layoutBlockTypes.minRoleToAdd,
    })
    .from(layoutBlockTypes)
    .leftJoin(scopes, eq(scopes.id, layoutBlockTypes.scopeId))
    .orderBy(
      asc(layoutBlockTypes.contentType),
      asc(layoutBlockTypes.blockType),
      sql`${scopes.label} asc nulls first`,
      sql`${layoutBlockTypes.minRoleToAdd} asc nulls first`,
    );

  return rows.map((row) => {
    const definition = registry.get(row.blockType);
    return {
      ...row,
      contentType: row.contentType as ContentType,
      label: definition?.label ?? row.blockType,
      registered: definition !== undefined,
    };
  });
}
