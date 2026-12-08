// Domain types of the layouts module.
import type { Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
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
