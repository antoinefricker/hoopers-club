import {
  AccessError,
  type AccessErrorCode,
  type ScopeBlockers,
} from '@hoopers-club/core/access/errors';
import { ZodError } from 'zod';

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** What still uses a scope, as a sentence part: "2 attributions de rôle, 1 invitation en attente et 3 images". */
function describeBlockers({
  assignments,
  invitations,
  images,
  blockTypeRules,
  pages,
  posts,
}: ScopeBlockers) {
  const parts = [
    assignments > 0 ? plural(assignments, 'attribution de rôle', 'attributions de rôle') : null,
    invitations > 0 ? plural(invitations, 'invitation en attente', 'invitations en attente') : null,
    images > 0 ? plural(images, 'image', 'images') : null,
    blockTypeRules > 0
      ? plural(blockTypeRules, 'règle de type de bloc', 'règles de types de blocs')
      : null,
    pages > 0 ? plural(pages, 'page', 'pages') : null,
    posts > 0 ? plural(posts, 'article', 'articles') : null,
  ].filter((part): part is string => part !== null);
  // "A", "A et B", "A, B et C".
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : parts.join('');
}

const messages: Record<AccessErrorCode, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour cette action.",
  out_of_scope: 'Vous ne pouvez pas gérer ce rôle sur ce périmètre.',
  self: 'Cette action est impossible sur votre propre compte.',
  outranked: 'Cet utilisateur a un rôle supérieur au vôtre.',
  invalid_assignment: 'Le rôle administrateur est toujours global.',
  user_not_found: "Ce compte n'existe plus.",
  scope_not_found: "Ce périmètre n'existe plus.",
  scope_name_taken: 'Un périmètre porte déjà cet identifiant.',
  scope_label_taken: 'Un périmètre porte déjà ce libellé.',
  scope_in_use: 'Ce périmètre est encore utilisé.',
  assignment_not_found: "Cet utilisateur n'a plus ce rôle.",
  last_admin: 'Impossible de retirer le dernier administrateur.',
  invitation_not_found: "Cette invitation n'existe plus.",
  invitation_invalid: "Ce lien d'invitation n'est plus valable.",
  invitation_expired: 'Cette invitation a expiré : renvoyez-la avant de modifier ses rôles.',
  invitation_pending: 'Cette adresse a déjà une invitation en attente : renvoyez-la ou annulez-la.',
  email_in_use: 'Cette adresse email appartient déjà à un compte.',
};

/** The French message for an access error. A refused scope deletion says what still uses it. */
export function accessErrorMessage(error: AccessError): string {
  if (error.code === 'scope_in_use' && error.blockers) {
    return `${messages.scope_in_use} Il reste ${describeBlockers(error.blockers)} : retirez-les avant de le supprimer.`;
  }
  return messages[error.code];
}

/**
 * Turns what a mutation threw into a message for the form. Access errors and validation errors
 * are expected; anything else is a bug or an outage and is thrown again.
 */
export function actionErrorMessage(error: unknown): string {
  if (error instanceof AccessError) return accessErrorMessage(error);
  if (error instanceof ZodError)
    return error.issues[0]?.message ?? 'Les informations saisies ne sont pas valides.';
  throw error;
}
