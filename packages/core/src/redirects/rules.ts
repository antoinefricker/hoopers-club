import type { Actor } from '../access/types';
import { MAX_PAGE_DEPTH, normalizePagePath, validateSlug } from '../pages/rules';

/** Redirects are managed by a global admin. */
export function canManageRedirects(actor: Actor): boolean {
  return actor.assignments.some(
    (assignment) => assignment.role === 'admin' && assignment.scopeId === null,
  );
}

export type RedirectPathCheck =
  { valid: true; path: string } | { valid: false; reason: 'invalid_path' | 'reserved_path' };

/**
 * The old address of a redirect, in the form pages are stored: no slash at either end, lowercase,
 * every segment a slug, at most as deep as a page. It cannot be empty, because the home page has
 * no old address, and its first segment cannot be one the application keeps for itself.
 */
export function checkRedirectPath(raw: string): RedirectPathCheck {
  const path = normalizePagePath(raw.trim());
  if (path === '') return { valid: false, reason: 'invalid_path' };
  const segments = path.split('/');
  if (segments.length > MAX_PAGE_DEPTH) return { valid: false, reason: 'invalid_path' };
  for (const [index, segment] of segments.entries()) {
    const check = validateSlug(segment, { atRoot: index === 0 });
    if (!check.valid)
      return {
        valid: false,
        reason: check.reason === 'reserved_slug' ? 'reserved_path' : 'invalid_path',
      };
  }
  return { valid: true, path };
}
