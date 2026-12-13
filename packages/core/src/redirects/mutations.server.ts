// Writes of the redirects: create, update and delete, for a global admin. The pages module still
// records redirects when a page is renamed or moved; this module is the manual side. Each write
// takes the lock of the page tree, so a page cannot take the old address between the check and
// the insert.
import { type Database, schema } from '@hoopers-club/db';
import { and, eq, ne } from 'drizzle-orm';

import { isConstraintViolation, UNIQUE_VIOLATION } from '../access/errors';
import type { Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
import { lockPageTree } from '../pages/mutations.server';
import { RedirectError } from './errors';
import { canManageRedirects, checkRedirectPath } from './rules';
import { parseRedirectInput } from './schemas';

const { pages, redirects } = schema;

function requireAdmin(actor: Actor) {
  if (!canManageRedirects(actor)) throw new RedirectError('forbidden');
}

/**
 * Checks what an admin gave and returns it in stored form. `redirectId` is the redirect being
 * edited, which may keep its own address.
 */
async function validate(tx: Executor, raw: unknown, redirectId?: string) {
  const input = parseRedirectInput(raw);
  const check = checkRedirectPath(input.fromPath);
  if (!check.valid) throw new RedirectError(check.reason);

  const [page] = await tx
    .select({ id: pages.id })
    .from(pages)
    .where(eq(pages.path, check.path))
    .limit(1);
  if (page) throw new RedirectError('path_taken');

  const [target] = await tx
    .select({ status: pages.publicationStatus })
    .from(pages)
    .where(eq(pages.id, input.pageId))
    .limit(1);
  if (!target || target.status === 'draft') throw new RedirectError('invalid_target');

  const [other] = await tx
    .select({ id: redirects.id })
    .from(redirects)
    .where(
      and(
        eq(redirects.fromPath, check.path),
        redirectId ? ne(redirects.id, redirectId) : undefined,
      ),
    )
    .limit(1);
  if (other) throw new RedirectError('from_path_taken');

  return { fromPath: check.path, pageId: input.pageId };
}

/** The unique index is the safety net behind the check, for two saves that run together. */
function mapViolation(error: unknown): never {
  if (isConstraintViolation(error, UNIQUE_VIOLATION)) throw new RedirectError('from_path_taken');
  throw error;
}

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** Creates a redirect from an old address to a page. Only an admin may. */
export async function createRedirect(db: Database, actor: Actor, input: unknown) {
  requireAdmin(actor);
  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const values = await validate(tx, input);
    try {
      const [created] = await tx.insert(redirects).values(values).returning();
      return created!;
    } catch (error) {
      return mapViolation(error);
    }
  });
}

/** Changes the old address and the target of a redirect. Only an admin may. */
export async function updateRedirect(db: Database, actor: Actor, id: string, input: unknown) {
  requireAdmin(actor);
  if (!isUuid(id)) throw new RedirectError('not_found');
  return db.transaction(async (tx) => {
    await lockPageTree(tx);
    const [existing] = await tx
      .select({ id: redirects.id })
      .from(redirects)
      .where(eq(redirects.id, id))
      .limit(1);
    if (!existing) throw new RedirectError('not_found');
    const values = await validate(tx, input, id);
    try {
      const [updated] = await tx
        .update(redirects)
        .set(values)
        .where(eq(redirects.id, id))
        .returning();
      return updated!;
    } catch (error) {
      return mapViolation(error);
    }
  });
}

/** Deletes a redirect: its old address answers `404` from then on. Only an admin may. */
export async function deleteRedirect(db: Database, actor: Actor, id: string): Promise<void> {
  requireAdmin(actor);
  if (!isUuid(id)) throw new RedirectError('not_found');
  const deleted = await db.delete(redirects).where(eq(redirects.id, id)).returning({
    id: redirects.id,
  });
  if (deleted.length === 0) throw new RedirectError('not_found');
}
