// The rules that decide who may do what with a page and when it is visible. Pure functions with
// no database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on any one of the effective scopes of
// the page (with no scope, only global assignments count).
import {
  atLeast,
  canView,
  effectiveRole,
  highestRole,
  mayChangeScopes,
  sameScopes,
} from '../access/rules';
import type { Actor, Role } from '../access/types';
import type { EffectivePage, PageNode, PageScopeChoice, PageSubject } from './types';

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type PageDenialReason =
  /** The actor does not hold the needed role anywhere. */
  | 'insufficient_role'
  /** The actor holds a high enough role, but not on this scope (or globally, for no scope). */
  | 'out_of_scope'
  /** A page cannot be restricted to a role above the one the actor holds on it. */
  | 'above_own_rank'
  /** Pages go 3 levels deep at most. */
  | 'max_depth'
  /** The home page has no parent, no children and is moved or deleted by no one below admin. */
  | 'home_page'
  /** An editor only deletes their own drafts. */
  | 'not_own_draft';

export type PageDecision = { allowed: true } | { allowed: false; reason: PageDenialReason };

const allow: PageDecision = { allowed: true };
const deny = (reason: PageDenialReason): PageDecision => ({ allowed: false, reason });

/** A root page is level 1: `club/teams/u13` is the deepest path. */
export const MAX_PAGE_DEPTH = 3;
export const MAX_SLUG_LENGTH = 60;

/**
 * The top-level slugs that belong to the application. `sitemap.xml` and `rss.xml` can never match
 * the slug format, they are listed so that the list reads like the routes it protects.
 */
export const RESERVED_SLUGS = [
  'blog',
  'admin',
  'auth',
  'api',
  'sitemap.xml',
  'rss.xml',
  'healthz',
  'compte',
  'medias',
] as const;

/** The role of the actor on a page whose effective scopes are in `subject`. */
function roleOn(actor: Actor | null, subject: PageSubject): Role {
  return effectiveRole(actor?.assignments ?? null, subject.scopeIds);
}

/** The denial for an actor who lacks `minimum` on the subject. */
function lackOf(actor: Actor, subject: PageSubject, minimum: Role): PageDecision {
  if (atLeast(roleOn(actor, subject), minimum)) return allow;
  return atLeast(highestRole(actor.assignments), minimum)
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/**
 * The effective scopes and minimum role of a page. The chain goes from the page up to its root: the
 * first page whose scope mode is not `inherit` decides the scopes (its own list, which replaces
 * the parent's, and is empty for no scope), and the first with a role decides the role. At the
 * root, `inherit` means no scope and the role is `public`.
 */
export function resolveEffective(
  chain: readonly Pick<PageNode, 'scopeMode' | 'scopeIds' | 'minRole'>[],
): EffectivePage {
  let scopeIds: string[] = [];
  for (const page of chain) {
    if (page.scopeMode === 'inherit') continue;
    scopeIds = page.scopeIds;
    break;
  }
  const minRole = chain.find((page) => page.minRole !== null)?.minRole ?? 'public';
  return { scopeIds, minRole };
}

/**
 * The Publication rule: a page is public when it is published and now is between its dates (both
 * optional). Once the end date has passed it is hidden and its status is left unchanged.
 */
export function isPubliclyVisible(
  page: Pick<PageNode, 'publicationStatus' | 'publicationStartDate' | 'publicationEndDate'>,
  now: Date,
): boolean {
  if (page.publicationStatus !== 'published') return false;
  if (page.publicationStartDate && now < page.publicationStartDate) return false;
  if (page.publicationEndDate && now >= page.publicationEndDate) return false;
  return true;
}

/** Whether a viewer (a visitor when null) has the rank a page needs. */
export function canViewPage(viewer: Actor | null, effective: EffectivePage): boolean {
  return canView(roleOn(viewer, effective), effective.minRole);
}

/** Editing a page needs `editor` or above on its effective scope. */
export function canEditPage(actor: Actor, subject: PageSubject): PageDecision {
  return lackOf(actor, subject, 'editor');
}

/**
 * Creating a page needs `editor` on the effective scope of its parent. A root page has no parent
 * and no scope, so it needs a global role.
 */
export function canCreatePage(actor: Actor, parent: PageSubject | null): PageDecision {
  return canEditPage(actor, parent ?? { scopeIds: [] });
}

/** Changing the status of a page (publishing, withdrawing) needs `manager`. */
export function canPublish(actor: Actor, subject: PageSubject): PageDecision {
  return lackOf(actor, subject, 'manager');
}

/** Deleting a page needs `manager`, and the home page needs a global `admin`. */
export function canDeletePage(
  actor: Actor,
  subject: PageSubject,
  page: Pick<PageNode, 'path'>,
): PageDecision {
  if (page.path === '') {
    return atLeast(effectiveRole(actor.assignments, null), 'admin') ? allow : deny('home_page');
  }
  return lackOf(actor, subject, 'manager');
}

/** An editor deletes their own drafts, and only those. */
export function canDeleteDraft(
  actor: Actor,
  subject: PageSubject,
  page: Pick<PageNode, 'createdBy' | 'publicationStatus' | 'path'>,
): PageDecision {
  const edit = canEditPage(actor, subject);
  if (!edit.allowed) return edit;
  if (page.path === '') return deny('home_page');
  return page.createdBy === actor.userId && page.publicationStatus === 'draft'
    ? allow
    : deny('not_own_draft');
}

/**
 * Changing the scopes of a page needs `manager` on the page, and only changes the scopes the actor
 * holds as a manager: the others stay as they are. `inherit` and an empty list can widen the
 * audience, so they need a global `manager`.
 */
export function canChangeScope(
  actor: Actor,
  subject: PageSubject,
  to: PageScopeChoice,
): PageDecision {
  const current = lackOf(actor, subject, 'manager');
  if (!current.allowed) return current;
  if (to.mode === 'inherit') return lackOf(actor, { scopeIds: [] }, 'manager');
  return mayChangeScopes(actor, subject.scopeIds, to.scopeIds) ? allow : deny('out_of_scope');
}

/** A page can be restricted up to the role the actor holds on it, so nobody locks themselves out. */
export function canSetMinRole(actor: Actor, subject: PageSubject, minRole: Role): PageDecision {
  return atLeast(roleOn(actor, subject), minRole) ? allow : deny('above_own_rank');
}

/**
 * Changing who may view a page (its own minimum role, or the one it inherits when it moves) needs
 * the rank of both the old and the new audience: nobody opens up a page restricted above their own
 * role, and nobody restricts one above it. Each side is measured on its own effective scope. A
 * change that leaves the effective role as it is needs nothing more than the edit right.
 */
export function canChangeMinRole(
  actor: Actor,
  current: EffectivePage,
  next: EffectivePage,
): PageDecision {
  if (current.minRole === next.minRole) return allow;
  const holdsCurrent = atLeast(roleOn(actor, current), current.minRole);
  const holdsNext = atLeast(roleOn(actor, next), next.minRole);
  return holdsCurrent && holdsNext ? allow : deny('above_own_rank');
}

/**
 * Moving a page needs the edit right on the page and on the new parent (a global role for the
 * root). The home page stays where it is.
 */
export function canMovePage(
  actor: Actor,
  page: Pick<PageNode, 'path'>,
  pageSubject: PageSubject,
  newParent: PageSubject | null,
): PageDecision {
  if (page.path === '') return deny('home_page');
  const edit = canEditPage(actor, pageSubject);
  if (!edit.allowed) return edit;
  return canCreatePage(actor, newParent);
}

/**
 * Whether a move changes the scopes the page inherits, so the screen can warn about it. A page
 * with its own scopes keeps them, and so do its descendants.
 */
export function scopeChangesOnMove(
  page: Pick<PageNode, 'scopeMode'>,
  fromParentScopeIds: readonly string[],
  toParentScopeIds: readonly string[],
): boolean {
  return page.scopeMode === 'inherit' && !sameScopes(fromParentScopeIds, toParentScopeIds);
}

/**
 * Whether a page may have a child. `parentDepth` is the parent's level (1 for a root page); the
 * home page never has children.
 */
export function canHaveChild(parent: Pick<PageNode, 'path'>, parentDepth: number): PageDecision {
  if (parent.path === '') return deny('home_page');
  return parentDepth + 1 > MAX_PAGE_DEPTH ? deny('max_depth') : allow;
}

export type SlugCheck =
  { valid: true } | { valid: false; reason: 'invalid_slug' | 'reserved_slug' };

const SLUG_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A slug is lowercase letters, digits and single hyphens, 1 to 60 characters. The reserved slugs
 * only collide with application routes at the top level, so they are refused at the root only.
 */
export function validateSlug(slug: string, options: { atRoot: boolean }): SlugCheck {
  if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH || !SLUG_FORMAT.test(slug)) {
    return { valid: false, reason: 'invalid_slug' };
  }
  if (options.atRoot && (RESERVED_SLUGS as readonly string[]).includes(slug)) {
    return { valid: false, reason: 'reserved_slug' };
  }
  return { valid: true };
}

/**
 * The path a request asks for, in the form pages are stored: no slashes at either end, no empty
 * segment and lowercase. The home page is the empty path.
 */
export function normalizePagePath(raw: string): string {
  return raw
    .split('/')
    .filter((segment) => segment.length > 0)
    .join('/')
    .toLowerCase();
}
