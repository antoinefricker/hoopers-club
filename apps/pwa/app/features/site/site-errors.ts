import { SiteError, type SiteErrorCode } from '@hoopers-club/core/site/errors';

const messages: Record<SiteErrorCode, string> = {
  forbidden: 'Seul un administrateur peut modifier l’en-tête du site.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
  header_image_not_public:
    'Les images de l’en-tête doivent être visibles par tout le monde : choisissez une image publique.',
};

/** The French sentence for a site settings error. */
export function siteErrorMessage(code: SiteErrorCode): string {
  return messages[code];
}

/** The HTTP status of the answer to a refused change of the settings. */
export function siteErrorStatus(code: SiteErrorCode): number {
  return code === 'forbidden' ? 403 : 422;
}

/**
 * Turns what the mutation threw into a status and a message for the form. A `SiteError` is
 * expected; anything else is a bug or an outage and is thrown again.
 */
export function siteActionError(error: unknown): { status: number; message: string } {
  if (error instanceof SiteError) {
    return { status: siteErrorStatus(error.code), message: siteErrorMessage(error.code) };
  }
  throw error;
}
