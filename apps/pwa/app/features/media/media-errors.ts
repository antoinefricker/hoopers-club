import { MediaError, type MediaErrorCode } from '@hoopers-club/core/media/errors';
import type { MediaDenialReason } from '@hoopers-club/core/media/rules';
import { ZodError } from 'zod';

/** "1 bloc", "3 blocs", and a vague "des blocs" when the count is unknown. */
const blocksOf = (blocks: number | undefined, one: string, many: string) =>
  blocks === undefined ? `des blocs` : `${blocks} ${blocks > 1 ? many : one}`;

const pagesOf = (pages: number) => `${pages} ${pages > 1 ? 'pages' : 'page'}`;
const postsOf = (posts: number) => `${posts} ${posts > 1 ? 'articles' : 'article'}`;

/** "2 pages", "1 article", "2 pages et 1 article"; empty when neither uses the image. */
function sharedOf(pages: number, posts: number): string {
  return [pages > 0 ? pagesOf(pages) : null, posts > 0 ? postsOf(posts) : null]
    .filter((part): part is string => part !== null)
    .join(' et ');
}

const messages: Record<
  Exclude<
    MediaErrorCode,
    | 'forbidden'
    | 'in_use'
    | 'used_by_lower_block'
    | 'used_by_page'
    | 'used_by_post'
    | 'used_by_site'
  >,
  string
> = {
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
  if (error.code === 'in_use') {
    const pages = error.pages ?? 0;
    const posts = error.posts ?? 0;
    const shared = sharedOf(pages, posts);
    if (error.site) {
      if (!error.blocks && !shared) {
        return 'Cette image est utilisée dans l’en-tête du site : retirez-la de l’en-tête avant de la supprimer.';
      }
      const uses = [
        ...(error.blocks ? [`dans ${blocksOf(error.blocks, 'bloc', 'blocs')}`] : []),
        ...(shared ? [`comme image de partage de ${shared}`] : []),
        'dans l’en-tête du site',
      ];
      const last = uses.pop();
      return `Cette image est utilisée ${uses.length > 0 ? `${uses.join(', ')} et ` : ''}${last} : retirez-la avant de la supprimer.`;
    }
    if (!shared) {
      return `Cette image est utilisée dans ${blocksOf(error.blocks, 'bloc', 'blocs')} : retirez-la des mises en page avant de la supprimer.`;
    }
    if (!error.blocks) {
      const where = posts > 0 ? 'ces contenus' : pages > 1 ? 'ces pages' : 'cette page';
      return `Cette image est l'image de partage de ${shared} : retirez-la de ${posts > 0 && pages + posts === 1 ? 'cet article' : where} avant de la supprimer.`;
    }
    return `Cette image est utilisée dans ${blocksOf(error.blocks, 'bloc', 'blocs')} et comme image de partage de ${shared} : retirez-la avant de la supprimer.`;
  }
  if (error.code === 'used_by_page') {
    return `Cette image est l'image de partage de ${pagesOf(error.pages ?? 1)} : elle doit rester publique.`;
  }
  if (error.code === 'used_by_post') {
    return `Cette image est l'image de partage de ${postsOf(error.posts ?? 1)} : elle doit rester publique.`;
  }
  if (error.code === 'used_by_site') {
    return 'Cette image est utilisée dans l’en-tête du site : elle doit rester publique.';
  }
  if (error.code === 'used_by_lower_block') {
    return `Cette image est utilisée dans ${blocksOf(error.blocks, 'bloc visible', 'blocs visibles')} par un rôle plus bas : elle ne peut pas être restreinte davantage.`;
  }
  return messages[error.code];
}

/** The HTTP status of the answer to a refused action. Documented in `media-routes.md`. */
export function mediaErrorStatus(error: MediaError): number {
  switch (error.code) {
    case 'forbidden':
      return 403;
    case 'in_use':
    case 'used_by_lower_block':
    case 'used_by_page':
    case 'used_by_post':
    case 'used_by_site':
      return 409;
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
