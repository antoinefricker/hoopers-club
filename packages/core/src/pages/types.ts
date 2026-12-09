// Domain types of the pages module.
import type { Role } from '../access/types';

export const PUBLICATION_STATUSES = ['draft', 'published', 'withdrawn'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/** How a page gets its scope: from its parent, none at all, or a given scope. */
export const PAGE_SCOPE_MODES = ['inherit', 'none', 'scope'] as const;
export type PageScopeMode = (typeof PAGE_SCOPE_MODES)[number];

/** A scope choice for a page: `scopeId` is set exactly when the mode is `scope`. */
export type PageScopeChoice =
  { mode: 'inherit' | 'none'; scopeId: null } | { mode: 'scope'; scopeId: string };

/** What the rules need to know about a page, as stored. */
export type PageNode = {
  id: string;
  parentId: string | null;
  slug: string;
  path: string;
  scopeMode: PageScopeMode;
  scopeId: string | null;
  /** Null means the page inherits the role of its parent. */
  minRole: Role | null;
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | null;
  publicationEndDate: Date | null;
  createdBy: string | null;
};

/**
 * The effective scope of a page, or null when it has none (then only global assignments count).
 * It decides which of the actor's roles apply to the page.
 */
export type PageSubject = { scopeId: string | null };

/** What a page's ancestors and itself add up to. */
export type EffectivePage = { scopeId: string | null; minRole: Role };
