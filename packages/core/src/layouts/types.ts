// Domain types of the layouts module.
import type { Executor } from '../access/queries.server';
import type { Actor, Role } from '../access/types';
import type { ImageStorage } from '../media/storage.server';

/** The kinds of content that carry a layout. */
export const CONTENT_TYPES = ['page', 'post'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

/**
 * What the rules need to know about the content that carries a layout: its effective scope, or
 * null when the content has none (then only global assignments count).
 */
export type LayoutSubject = { scopeId: string | null };

/** What a block can use, on the server, to turn its stored data into what a viewer receives. */
export type ResolveContext = {
  db: Executor;
  storage: ImageStorage;
  /** The signed-in user, or null for a visitor. */
  viewer: Actor | null;
  subject: LayoutSubject;
};

/** A block as stored, with its content. */
export type StoredBlock = { id: string; type: string; minRole: Role; data: unknown };

/**
 * A block the actor may not see, or of a type that is not registered: what an editor receives
 * instead of it. It can be moved but not edited or removed, and the server keeps its content.
 */
export type LockedBlock = { id: string; type: string; minRole: Role; locked: true };

/** A layout as the editor needs it. */
export type EditableLayout = {
  id: string;
  contentType: ContentType;
  /** Goes up with every save; sent back with the save to detect that someone else saved first. */
  version: number;
  blocks: (StoredBlock | LockedBlock)[];
  /** The registered block types the actor may add. */
  allowedTypes: string[];
};

/** An image of a gallery as a viewer receives it. */
export type ViewImage = {
  id: string;
  altText: string;
  width: number;
  height: number;
  /** Where to read each variant: the CDN for a public image, the app for a restricted one. */
  urls: Record<'320' | '800' | '1600', string>;
};

/** A block as a viewer receives it. The data of a gallery is `{ images: ViewImage[] }`. */
export type ViewBlock = { id: string; type: string; data: unknown };

/**
 * A block as the editor saves it. A `locked` entry only gives the id and the place of a block the
 * editor could not see: the server keeps its content.
 */
export type SaveBlock =
  { id: string; type: string; minRole: Role; data: unknown } | { id: string; locked: true };

/** What a save sends: the version the editor loaded, and every block in display order. */
export type SaveLayoutInput = { expectedVersion: number; blocks: SaveBlock[] };

/** A block type rule as the administration lists it. */
export type BlockTypeRuleSummary = {
  id: string;
  contentType: ContentType;
  blockType: string;
  /** The French label of the registered type, or the type itself when it is no longer registered. */
  label: string;
  registered: boolean;
  scopeId: string | null;
  scopeLabel: string | null;
  /** The role needed to add the block; null means every editor. */
  minRoleToAdd: Role | null;
};

/** What an admin gives to add a block type rule. */
export type BlockTypeRuleInput = {
  contentType: ContentType;
  blockType: string;
  scopeId: string | null;
  minRoleToAdd: Role | null;
};
