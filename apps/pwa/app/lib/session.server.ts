import { getAssignments } from '@hoopers-club/core/access/queries.server';
import { atLeast, effectiveRole, highestRole } from '@hoopers-club/core/access/rules';
import type { Actor, Role } from '@hoopers-club/core/access/types';
import { redirect } from 'react-router';

import { auth } from './auth.server';
import { database } from './db.server';

/** The signed-in user of a request, or `null` for a visitor. */
export async function getUser(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user ?? null;
}

/** Sends a visitor to the login page, which brings them back to the requested page. */
export function redirectToLogin(request: Request) {
  const url = new URL(request.url);
  const redirectTo = encodeURIComponent(`${url.pathname}${url.search}`);
  return redirect(`/auth/connexion?redirectTo=${redirectTo}`);
}

/**
 * The signed-in user of a request. A visitor is redirected to the login page, which brings
 * them back to the requested page after they sign in.
 */
export async function requireUser(request: Request) {
  const user = await getUser(request);
  if (user) return user;
  throw redirectToLogin(request);
}

/** A signed-in user with what they were given: the actor of the access rules. */
export type Access = {
  user: NonNullable<Awaited<ReturnType<typeof getUser>>>;
  actor: Actor;
};

/** The signed-in user of a request and their assignments, or `null` for a visitor. */
export async function getAccess(request: Request): Promise<Access | null> {
  const user = await getUser(request);
  if (!user) return null;
  const assignments = await getAssignments(database.db, user.id);
  return { user, actor: { userId: user.id, assignments } };
}

/**
 * The signed-in user of a request and their assignments. A visitor is redirected to the login
 * page, which brings them back after signing in.
 */
export async function requireAccess(request: Request): Promise<Access> {
  const access = await getAccess(request);
  if (!access) throw redirectToLogin(request);
  return access;
}

/**
 * The signed-in user of a request and their assignments, who must have at least `minimum`:
 * on the scope given in `options.scopeId` (null for global rights, or a list of scopes of which
 * one is enough), or, when it is left out,
 * anywhere (the highest role they hold in any scope).
 *
 * A visitor is redirected to the login page, which brings them back after signing in. A signed-in
 * user whose rank is too low gets a 403 response, which the root route shows as an "access
 * denied" page.
 */
export async function requireRole(
  request: Request,
  minimum: Role,
  options: { scopeId?: string | readonly string[] | null } = {},
): Promise<Access & { role: Role }> {
  const access = await requireAccess(request);

  const role =
    options.scopeId === undefined
      ? highestRole(access.actor.assignments)
      : effectiveRole(access.actor.assignments, options.scopeId);
  if (!atLeast(role, minimum)) {
    throw new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
  }
  return { ...access, role };
}
