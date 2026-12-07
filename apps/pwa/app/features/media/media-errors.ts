import { MediaError, type MediaErrorCode } from '@hoopers-club/core/media/errors';
import type { MediaDenialReason } from '@hoopers-club/core/media/rules';
import { ZodError } from 'zod';

const messages: Record<Exclude<MediaErrorCode, 'forbidden'>, string> = {
  empty: 'Le fichier est vide.',
  too_large: 'Le fichier dépasse 10 Mo.',
  unsupported_format: 'Format non pris en charge : utilisez une image JPG, PNG ou WebP.',
  unreadable_image: 'Cette image est illisible ou abîmée.',
  too_many_pixels: 'Cette image est trop grande (40 mégapixels au maximum).',
  alt_required: 'Saisissez un texte alternatif.',
  alt_too_long: 'Le texte alternatif ne doit pas dépasser 300 caractères.',
  not_found: "Cette image n'existe plus.",
  scope_not_found: "Ce périmètre n'existe plus.",
  storage_failed: 'Le stockage des images ne répond pas : réessayez dans un instant.',
};

const forbidden: Record<MediaDenialReason, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour cette action.",
  out_of_scope: 'Vous ne pouvez pas gérer les images de ce périmètre.',
  not_uploader: "Seul l'auteur d'une image ou un gestionnaire peut la supprimer.",
};

/** The French message for a media error. */
export function mediaErrorMessage(error: MediaError): string {
  if (error.code === 'forbidden') return forbidden[error.reason ?? 'insufficient_role'];
  return messages[error.code];
}

/** The HTTP status of the answer to a refused action. Documented in `media-routes.md`. */
export function mediaErrorStatus(error: MediaError): number {
  switch (error.code) {
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    case 'too_large':
      return 413;
    case 'unsupported_format':
      return 415;
    case 'storage_failed':
      return 502;
    default:
      return 400;
  }
}

/**
 * Turns what a mutation threw into a status and a message for the form. Media errors and
 * validation errors are expected; anything else is a bug or an outage and is thrown again.
 */
export function mediaActionError(error: unknown): { status: number; message: string } {
  if (error instanceof MediaError) {
    return { status: mediaErrorStatus(error), message: mediaErrorMessage(error) };
  }
  if (error instanceof ZodError) {
    return {
      status: 400,
      message: error.issues[0]?.message ?? 'Les informations saisies ne sont pas valides.',
    };
  }
  throw error;
}
