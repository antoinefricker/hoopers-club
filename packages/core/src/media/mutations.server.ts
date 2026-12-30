// Writes of the media library: upload, update and delete (Drizzle and object storage).
//
// An image is a row and four files (`original` and three variants). The files of a public image
// are in the public bucket, the others in the private one, so changing who may see an image can
// move its files. The order of the steps below keeps the row and the files telling the same
// story, whatever fails.
import { randomUUID } from 'node:crypto';

import { type Database, schema } from '@hoopers-club/db';
import { eq } from 'drizzle-orm';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation } from '../access/errors';
import { atLeast, sameScopes } from '../access/rules';
import type { Actor, Role } from '../access/types';
import { VARIANTS } from './constants';
import { MediaError } from './errors';
import { processImage, storedContentType, variantKey } from './process.server';
import { isImageId, toImage, withScopes } from './queries.server';
import {
  canChangeImageVisibility,
  canDeleteImage,
  canEditImage,
  canUploadImage,
  type MediaDecision,
} from './rules';
import { altTextSchema, FILENAME_MAX_LENGTH, minRoleSchema } from './schemas';
import type { Bucket, ImageStorage } from './storage.server';
import type { Image, ImagePatch, UploadInput } from './types';
import { imageUsage, postSeoImageUsage, seoImageUsage, siteImageUsage } from './usage.server';

const { images, imageScopes } = schema;

/** Replaces the scopes of an image. */
async function writeImageScopes(
  tx: Pick<Database, 'delete' | 'insert'>,
  imageId: string,
  scopeIds: readonly string[],
) {
  await tx.delete(imageScopes).where(eq(imageScopes.imageId, imageId));
  if (scopeIds.length > 0) {
    await tx.insert(imageScopes).values(scopeIds.map((scopeId) => ({ imageId, scopeId })));
  }
}

/** Public images are in the public bucket, everything else in the private one. */
const bucketOf = (minRole: Role): Bucket => (minRole === 'public' ? 'public' : 'private');

/** The storage keys of the four files of an image. */
const keysOf = (image: Pick<Image, 'id' | 'mimeType'>) =>
  VARIANTS.map((variant) => variantKey(image.id, variant, image.mimeType));

/** A problem that needs a human but must not fail the operation, like a leftover file. */
function report(message: string, error: unknown) {
  console.error(`[media] ${message}`, error);
}

function requireAllowed(decision: MediaDecision) {
  if (!decision.allowed) throw new MediaError('forbidden', decision.reason);
}

/** The alternative text as it is stored, or a `MediaError` saying what is wrong with it. */
function parseAltText(value: string): string {
  const parsed = altTextSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new MediaError(value.trim().length === 0 ? 'alt_required' : 'alt_too_long');
}

/** The name kept for display: trimmed and cut, with a fallback for a file without a name. */
function displayName(name: string): string {
  return name.trim().slice(0, FILENAME_MAX_LENGTH) || 'image';
}

/** Removes files as well as it can, for cleanups that run after something else failed. */
async function removeQuietly(storage: ImageStorage, bucket: Bucket, keys: readonly string[]) {
  try {
    await storage.remove(bucket, keys);
  } catch (error) {
    report(`could not remove ${keys.length} file(s) from the ${bucket} bucket`, error);
  }
}

/**
 * Uploads an image: checks the rule and the file, writes the four files, then the row. If any of
 * it fails, the files already written are removed and nothing is left behind.
 */
export async function uploadImage(
  db: Database,
  storage: ImageStorage,
  actor: Actor,
  input: UploadInput,
): Promise<Image> {
  requireAllowed(canUploadImage(actor, input.scopeIds));
  const altText = parseAltText(input.altText);
  const minRole = minRoleSchema.parse(input.minRole);

  const processed = await processImage(input.file.bytes);
  const id = randomUUID();
  const bucket = bucketOf(minRole);
  const files = [
    {
      key: variantKey(id, 'original', processed.mimeType),
      body: processed.original,
      contentType: storedContentType('original', processed.mimeType),
    },
    ...processed.variants.map(({ variant, body }) => ({
      key: variantKey(id, variant, processed.mimeType),
      body,
      contentType: storedContentType(variant, processed.mimeType),
    })),
  ];
  const keys = files.map((file) => file.key);

  try {
    for (const file of files) await storage.put(bucket, file.key, file.body, file.contentType);
  } catch (error) {
    report(`upload of image ${id} failed while writing files`, error);
    await removeQuietly(storage, bucket, keys);
    throw new MediaError('storage_failed');
  }

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(images)
        .values({
          id,
          filename: displayName(input.file.name),
          altText,
          mimeType: processed.mimeType,
          sizeBytes: processed.original.length,
          width: processed.width,
          height: processed.height,
          minRole,
          createdBy: actor.userId,
        })
        .returning();
      await writeImageScopes(tx, id, input.scopeIds);
      return toImage(row!, input.scopeIds);
    });
  } catch (error) {
    await removeQuietly(storage, bucket, keys);
    if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION, 'image_scopes_scope_id_scopes_id_fk')) {
      throw new MediaError('scope_not_found');
    }
    throw error;
  }
}

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Loads an image and locks its row until the transaction ends, so changes to it queue up. */
async function lockImage(tx: Transaction, id: string): Promise<Image> {
  if (!isImageId(id)) throw new MediaError('not_found');
  const [row] = await tx.select().from(images).where(eq(images.id, id)).for('update');
  if (!row) throw new MediaError('not_found');
  return (await withScopes(tx, [row]))[0]!;
}

/**
 * An image may not be more restricted than a block that shows it: that block would lose it. Nor
 * may it stop being public while a page uses it as its SEO image, or the header of the site as its
 * banner or logo: both are read by everyone.
 */
async function requireFitsBlocks(tx: Transaction, id: string, minRole: Role) {
  const used = (await imageUsage(tx, [id])).get(id);
  if (used && !atLeast(used.lowestMinRole, minRole)) {
    throw new MediaError('used_by_lower_block', undefined, used.blocks);
  }
  const seoPages = (await seoImageUsage(tx, [id])).get(id);
  if (seoPages && minRole !== 'public') {
    throw new MediaError('used_by_page', undefined, undefined, seoPages);
  }
  const seoPosts = (await postSeoImageUsage(tx, [id])).get(id);
  if (seoPosts && minRole !== 'public') {
    throw new MediaError('used_by_post', undefined, undefined, undefined, undefined, seoPosts);
  }
  if (minRole !== 'public' && (await siteImageUsage(tx, [id])).has(id)) {
    throw new MediaError('used_by_site');
  }
}

async function copyAll(storage: ImageStorage, from: Bucket, to: Bucket, keys: readonly string[]) {
  for (const key of keys) await storage.copy(from, to, key);
}

/**
 * Changes an image. The alternative text needs `editor` on its scope; the minimum role and the
 * scope need `manager` (see `canChangeImageVisibility`). A change of minimum role that crosses
 * between public and restricted moves the files:
 *
 * - public to restricted: copy to the private bucket, update the row, delete from the public
 *   bucket, then commit. If the delete fails the row stays public and its files stay complete,
 *   so a restricted image is never left readable in public by accident.
 * - restricted to public: copy to the public bucket, update the row, commit, then delete from
 *   the private bucket. A leftover private copy is harmless, so a failure there is only logged.
 */
export async function updateImage(
  db: Database,
  storage: ImageStorage,
  actor: Actor,
  id: string,
  patch: ImagePatch,
): Promise<Image> {
  const minRole = patch.minRole === undefined ? undefined : minRoleSchema.parse(patch.minRole);
  let afterCommit: (() => Promise<void>) | undefined;

  const updated = await db.transaction(async (tx) => {
    const current = await lockImage(tx, id);
    const changes: Partial<Pick<typeof images.$inferInsert, 'altText' | 'minRole'>> = {};
    let scopeIds: string[] | undefined;

    if (patch.altText !== undefined) {
      requireAllowed(canEditImage(actor, current));
      const altText = parseAltText(patch.altText);
      if (altText !== current.altText) changes.altText = altText;
    }

    const next = {
      minRole: minRole ?? current.minRole,
      scopeIds: patch.scopeIds === undefined ? current.scopeIds : patch.scopeIds,
    };
    const scopesChanged = !sameScopes(next.scopeIds, current.scopeIds);
    if (next.minRole !== current.minRole || scopesChanged) {
      requireAllowed(canChangeImageVisibility(actor, current, next));
      await requireFitsBlocks(tx, id, next.minRole);
      changes.minRole = next.minRole;
      if (scopesChanged) scopeIds = next.scopeIds;
    }
    if (Object.keys(changes).length === 0 && scopeIds === undefined) return current;

    const from = bucketOf(current.minRole);
    const to = bucketOf(next.minRole);
    const keys = keysOf(current);
    const moves = from !== to;

    if (moves) {
      try {
        await copyAll(storage, from, to, keys);
      } catch (error) {
        report(`could not copy the files of image ${id} to the ${to} bucket`, error);
        await removeQuietly(storage, to, keys);
        throw new MediaError('storage_failed');
      }
    }

    let row: typeof images.$inferSelect | undefined;
    // Whether the files that were deleted from the public bucket could not be put back: then the
    // private copies are the only complete set and must stay.
    let keepCopies = false;
    try {
      if (Object.keys(changes).length > 0) {
        [row] = await tx.update(images).set(changes).where(eq(images.id, id)).returning();
      }
      if (scopeIds !== undefined) await writeImageScopes(tx, id, scopeIds);
      if (moves && to === 'private') {
        // Leaving the public bucket must succeed before the change is committed.
        try {
          await storage.remove('public', keys);
        } catch (error) {
          report(`could not remove the public files of image ${id}`, error);
          // Some may be gone: put back any that is missing, then drop the private copies.
          await copyAll(storage, 'private', 'public', keys).catch((restoreError: unknown) => {
            keepCopies = true;
            report(`could not restore the public files of image ${id}`, restoreError);
          });
          throw new MediaError('storage_failed');
        }
      }
    } catch (error) {
      // The row is not changed: the copies made in the other bucket are not needed.
      if (moves && !keepCopies) await removeQuietly(storage, to, keys);
      throw error;
    }

    if (moves && to === 'public') {
      afterCommit = () => removeQuietly(storage, 'private', keys);
    }
    return toImage(row ?? current, scopeIds ?? current.scopeIds);
  });

  await afterCommit?.();
  return updated;
}

/**
 * Deletes an image: a `manager` of its scope, or the `editor` who uploaded it. The row goes
 * first; the files are removed after the commit and a failure there is logged, not thrown, since
 * the image is already gone for everyone.
 */
export async function deleteImage(
  db: Database,
  storage: ImageStorage,
  actor: Actor,
  id: string,
): Promise<void> {
  const removed = await db.transaction(async (tx) => {
    const image = await lockImage(tx, id);
    requireAllowed(canDeleteImage(actor, image));
    // The row is locked, so no layout can link the image between this check and the delete. The
    // foreign key is the last line of defence.
    const used = (await imageUsage(tx, [id])).get(id);
    const seoPages = (await seoImageUsage(tx, [id])).get(id);
    const seoPosts = (await postSeoImageUsage(tx, [id])).get(id);
    const site = (await siteImageUsage(tx, [id])).has(id);
    if (used || seoPages || seoPosts || site) {
      throw new MediaError(
        'in_use',
        undefined,
        used?.blocks ?? 0,
        seoPages ?? 0,
        site,
        seoPosts ?? 0,
      );
    }
    try {
      await tx.delete(images).where(eq(images.id, id));
    } catch (error) {
      if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) throw new MediaError('in_use');
      throw error;
    }
    return image;
  });

  try {
    await storage.remove(bucketOf(removed.minRole), keysOf(removed));
  } catch (error) {
    report(`image ${id} was deleted but its files could not be removed`, error);
  }
}
