import { RedirectError, type RedirectErrorCode } from '@hoopers-club/core/redirects/errors';

const messages: Record<RedirectErrorCode, string> = {
  not_found: "Cette redirection n'existe plus.",
  forbidden: "Vous n'avez pas les droits nécessaires pour gérer les redirections.",
  invalid_path:
    "L'ancienne adresse ne peut contenir que des lettres minuscules, des chiffres et des tirets simples, sur 3 niveaux au maximum.",
  reserved_path: 'Cette adresse est réservée par le site.',
  path_taken: 'Une page utilise déjà cette adresse : une redirection ne serait jamais suivie.',
  from_path_taken: 'Une autre redirection part déjà de cette adresse.',
  invalid_target: "Choisissez une page existante qui n'est pas un brouillon.",
  invalid_input: 'Les informations saisies ne sont pas valides.',
};

/** The French sentence for a redirect error. */
export function redirectErrorMessage(code: RedirectErrorCode): string {
  return messages[code];
}

/** The message for what a mutation threw. Anything but a redirect error is a bug: thrown again. */
export function redirectActionError(error: unknown): string {
  if (error instanceof RedirectError) return redirectErrorMessage(error.code);
  throw error;
}
