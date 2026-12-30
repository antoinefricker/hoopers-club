import { LayoutError, type LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import type { LayoutDenialReason } from '@hoopers-club/core/layouts/rules';
import { PageError, type PageErrorCode } from '@hoopers-club/core/pages/errors';
import type { PageDenialReason } from '@hoopers-club/core/pages/rules';

import { layoutErrorMessage } from '../layouts/layout-errors';

const messages: Record<Exclude<PageErrorCode, 'forbidden'>, string> = {
  not_found: "Cette page n'existe plus.",
  conflict:
    'Cette page a été modifiée par une autre personne. Rechargez la page pour voir ses changements.',
  slug_taken: 'Une autre page utilise déjà cette adresse.',
  invalid_slug:
    "L'adresse ne peut contenir que des lettres minuscules, des chiffres et des tirets simples (60 caractères au maximum).",
  reserved_slug: 'Cette adresse est réservée par le site.',
  max_depth: 'Les pages ne peuvent pas dépasser 3 niveaux.',
  has_children: "Cette page a des sous-pages : déplacez-les ou supprimez-les d'abord.",
  home_page: "La page d'accueil n'a ni parent ni sous-pages, et son adresse reste vide.",
  invalid_publication_dates: 'La date de fin doit être après la date de début.',
  seo_image_out_of_scope:
    "L'image de partage est réservée à d'autres périmètres que ceux de cette page.",
  seo_image_not_public: "L'image de partage doit être une image visible par tout le monde.",
  invalid_parent: "Cette page parente n'est pas valide.",
  invalid_position: 'La liste a changé : rechargez la page et recommencez.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
};

const forbidden: Record<PageDenialReason, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour cette action sur les pages.",
  out_of_scope: 'Vous ne pouvez pas gérer les pages de ce périmètre.',
  above_own_rank: 'Vous ne pouvez pas réserver une page à un rôle supérieur au vôtre.',
  max_depth: 'Les pages ne peuvent pas dépasser 3 niveaux.',
  home_page: "La page d'accueil ne peut pas être déplacée ni supprimée par vous.",
  not_own_draft: 'Un éditeur ne peut supprimer que ses propres brouillons.',
};

/** The French sentence for a page error. */
export function pageErrorMessage(code: PageErrorCode, reason?: PageDenialReason): string {
  if (code === 'forbidden') return forbidden[reason ?? 'insufficient_role'];
  return messages[code];
}

/** The HTTP status of an answer to a refused page action. */
export function pageErrorStatus(code: PageErrorCode | LayoutErrorCode): number {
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

/** What an action answers when a page or layout rule refused: a status, a message and the layout code. */
export type PageActionError = {
  status: number;
  message: string;
  /** Set when the layout caused the refusal: the editor shows it above the blocks. */
  layoutError?: { code: LayoutErrorCode; reason?: LayoutDenialReason };
};

/**
 * Turns what a page mutation threw into a status and a message for the form. Page and layout
 * errors are expected; anything else is a bug or an outage and is thrown again.
 */
export function pageActionError(error: unknown): PageActionError {
  if (error instanceof PageError) {
    return {
      status: pageErrorStatus(error.code),
      message: pageErrorMessage(error.code, error.reason),
    };
  }
  if (error instanceof LayoutError) {
    return {
      status: pageErrorStatus(error.code),
      message: layoutErrorMessage(error.code, error.reason),
      layoutError: {
        code: error.code,
        ...(error.reason ? { reason: error.reason } : {}),
      },
    };
  }
  throw error;
}
