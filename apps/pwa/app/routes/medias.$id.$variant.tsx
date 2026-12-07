import { PRESIGNED_URL_SECONDS, type Variant, VARIANTS } from '@hoopers-club/core/media/constants';
import { variantKey } from '@hoopers-club/core/media/process.server';
import { getImage } from '@hoopers-club/core/media/queries.server';
import { canViewImage } from '@hoopers-club/core/media/rules';
import { redirect } from 'react-router';

import { database } from '~/lib/db.server';
import { getAccess } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

import type { Route } from './+types/medias.$id.$variant';

const isVariant = (value: string | undefined): value is Variant =>
  VARIANTS.includes(value as Variant);

/** An answer with no body, which nobody caches: a refusal tells nothing about the image. */
const answer = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Serves an image, whatever its visibility, so a link survives a change of visibility.
 * A public image redirects to the public bucket (the CDN in production). A restricted one
 * redirects to a short-lived signed URL, after the viewer's rank was checked. A visitor who may
 * not see it gets 401, a signed-in user 403, and an image that does not exist 404.
 * See `documentation/media-routes.md`.
 */
export async function loader({ request, params }: Route.LoaderArgs) {
  if (!isVariant(params.variant)) return answer(404);
  const image = await getImage(database.db, params.id);
  if (!image) return answer(404);

  const key = variantKey(image.id, params.variant, image.mimeType);

  // A public image is for everyone: no need to look at the session.
  if (image.minRole === 'public') {
    return redirect(storage.publicUrl(key), {
      headers: { 'Cache-Control': 'public, max-age=300' },
    });
  }

  const access = await getAccess(request);
  if (!canViewImage(access?.actor ?? null, image)) return answer(access ? 403 : 401);

  return redirect(await storage.presignedUrl(key, PRESIGNED_URL_SECONDS), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
