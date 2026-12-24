import type { IssueCode } from '@hoopers-club/core/plays/engine/types';
import { PlayError, type PlayErrorCode } from '@hoopers-club/core/plays/errors';
import type { PlayDenialReason } from '@hoopers-club/core/plays/rules';

const messages: Record<Exclude<PlayErrorCode, 'forbidden'>, string> = {
  not_found: "Ce système n'existe plus.",
  conflict:
    'Ce système a été modifié par une autre personne. Rechargez la page pour voir ses changements.',
  invalid_document: "Le dessin du système n'est pas valide.",
  document_has_issues:
    'Ce système contient des erreurs : corrigez-les avant de le publier, ou enregistrez-le comme brouillon.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
};

const forbidden: Record<PlayDenialReason, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour cette action sur les systèmes.",
  out_of_scope: 'Vous ne pouvez pas gérer les systèmes de ce périmètre.',
  above_own_rank: 'Vous ne pouvez pas réserver un système à un rôle supérieur au vôtre.',
  not_own_draft: 'Un éditeur ne peut supprimer que ses propres brouillons.',
};

const issueMessages: Partial<Record<IssueCode, string>> = {
  'unknown-entity-track': 'Un tracé ne correspond ni à un joueur ni à un ballon du système.',
  'player-holds-several-balls': 'Un joueur ne peut pas tenir plusieurs ballons en même temps.',
};

/**
 * The French sentence for a problem found in a play, for the codes that have one. The others are
 * still shown with the engine's English message (see the backlog).
 */
export function playIssueMessage(code: IssueCode): string | undefined {
  return issueMessages[code];
}

/** The French sentence for a play error. */
export function playErrorMessage(code: PlayErrorCode, reason?: PlayDenialReason): string {
  if (code === 'forbidden') return forbidden[reason ?? 'insufficient_role'];
  return messages[code];
}

/** The HTTP status of an answer to a refused play action. */
export function playErrorStatus(code: PlayErrorCode): number {
  switch (code) {
    case 'conflict':
      return 409;
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    default:
      return 422;
  }
}

/**
 * Turns what a play mutation threw into a status and a message for the screen. Play errors are
 * expected; anything else is a bug or an outage and is thrown again.
 */
export function playActionError(error: unknown): { status: number; message: string } {
  if (error instanceof PlayError) {
    return {
      status: playErrorStatus(error.code),
      message: playErrorMessage(error.code, error.reason),
    };
  }
  throw error;
}
