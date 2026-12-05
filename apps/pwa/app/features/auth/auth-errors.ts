type AuthError = { code?: string; status?: number } | null | undefined;

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Adresse email ou mot de passe incorrect.',
  INVALID_OTP: 'Ce code est incorrect.',
  OTP_EXPIRED: 'Ce code a expiré. Demandez-en un nouveau.',
  TOO_MANY_ATTEMPTS: 'Trop de tentatives avec ce code. Demandez-en un nouveau.',
  INVALID_TOKEN: 'Ce lien est invalide ou a expiré. Faites une nouvelle demande.',
  INVALID_PASSWORD: 'Le mot de passe actuel est incorrect.',
  PASSWORD_TOO_SHORT: 'Le mot de passe doit contenir au moins 12 caractères.',
  PASSWORD_TOO_LONG: 'Le mot de passe ne doit pas dépasser 128 caractères.',
  INVALID_ORIGIN: 'Cette requête a été refusée. Rechargez la page et réessayez.',
};

const RATE_LIMITED = 'Trop de tentatives. Réessayez dans quelques instants.';
const UNKNOWN = 'Une erreur est survenue. Réessayez dans quelques instants.';

/** The French message shown to the user for an error returned by Better Auth. */
export function authErrorMessage(error: AuthError): string {
  if (error?.status === 429) return RATE_LIMITED;
  if (error?.code && error.code in messages) return messages[error.code]!;
  return UNKNOWN;
}

export const MIN_PASSWORD_LENGTH = 12;
