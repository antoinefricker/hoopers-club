import { LayoutError, type LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import type { LayoutDenialReason } from '@hoopers-club/core/layouts/rules';
import {
  PostError,
  type PostErrorCode,
  TaxonomyError,
  type TaxonomyErrorCode,
} from '@hoopers-club/core/posts/errors';
import type { PostDenialReason } from '@hoopers-club/core/posts/rules';

import { layoutErrorMessage } from '../layouts/layout-errors';

const messages: Record<Exclude<PostErrorCode, 'forbidden'>, string> = {
  not_found: "Cet article n'existe plus.",
  conflict:
    'Cet article a été modifié par une autre personne. Rechargez la page pour voir ses changements.',
  slug_taken: 'Un autre article utilise déjà cette adresse.',
  invalid_slug:
    "L'adresse ne peut contenir que des lettres minuscules, des chiffres et des tirets simples (60 caractères au maximum).",
  invalid_publication_dates:
    'Un article publié a besoin d’une date de début, et la date de fin doit être après la date de début.',
  seo_image_out_of_scope:
    "L'image de partage est réservée à d'autres périmètres que ceux de cet article.",
  seo_image_not_public: "L'image de partage doit être une image visible par tout le monde.",
  invalid_category: "Une des catégories choisies n'existe plus.",
  invalid_tag: "Une des étiquettes choisies n'existe plus.",
  too_many_categories: 'Un article a 3 catégories au maximum.',
  too_many_tags: 'Un article a 10 étiquettes au maximum.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
};

const forbidden: Record<PostDenialReason, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour cette action sur les articles.",
  out_of_scope: 'Vous ne pouvez pas gérer les articles de ce périmètre.',
  above_own_rank: 'Vous ne pouvez pas réserver un article à un rôle supérieur au vôtre.',
  not_own_draft: 'Un éditeur ne peut supprimer que ses propres brouillons.',
};

/** The French sentence for a post error. */
export function postErrorMessage(code: PostErrorCode, reason?: PostDenialReason): string {
  if (code === 'forbidden') return forbidden[reason ?? 'insufficient_role'];
  return messages[code];
}

/** The HTTP status of an answer to a refused post action. */
export function postErrorStatus(code: PostErrorCode | LayoutErrorCode): number {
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

/** What an action answers when a post or layout rule refused: a status, a message and the layout code. */
export type PostActionError = {
  status: number;
  message: string;
  /** Set when the layout caused the refusal: the editor shows it above the blocks. */
  layoutError?: { code: LayoutErrorCode; reason?: LayoutDenialReason };
};

/**
 * Turns what a post mutation threw into a status and a message for the form. Post and layout
 * errors are expected; anything else is a bug or an outage and is thrown again.
 */
export function postActionError(error: unknown): PostActionError {
  if (error instanceof PostError) {
    return {
      status: postErrorStatus(error.code),
      message: postErrorMessage(error.code, error.reason),
    };
  }
  if (error instanceof LayoutError) {
    return {
      status: postErrorStatus(error.code),
      message: layoutErrorMessage(error.code, error.reason),
      layoutError: { code: error.code, ...(error.reason ? { reason: error.reason } : {}) },
    };
  }
  throw error;
}

const taxonomyMessages: Record<Exclude<TaxonomyErrorCode, 'in_use'>, string> = {
  not_found: "Cet élément n'existe plus.",
  forbidden: 'Seul un gestionnaire peut gérer les catégories et les étiquettes.',
  slug_taken: 'Un autre élément du même type utilise déjà cette adresse.',
  label_taken: 'Un autre élément du même type porte déjà ce nom.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
};

/** The French sentence for a category or tag error; a category in use says how many posts use it. */
export function taxonomyErrorMessage(code: TaxonomyErrorCode, postCount?: number): string {
  if (code === 'in_use') {
    const count = postCount ?? 0;
    return count > 0
      ? `Cette catégorie est utilisée par ${count} ${count > 1 ? 'articles' : 'article'} : retirez-la de ${count > 1 ? 'ces articles' : 'cet article'} avant de la supprimer.`
      : 'Cette catégorie est utilisée par des articles : retirez-la avant de la supprimer.';
  }
  return taxonomyMessages[code];
}

/** The HTTP status of an answer to a refused category or tag action. */
export function taxonomyErrorStatus(code: TaxonomyErrorCode): number {
  switch (code) {
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    case 'in_use':
      return 409;
    default:
      return 422;
  }
}

/** What an action answers for a category or tag: a status and a message. */
export function taxonomyActionError(error: unknown): { status: number; message: string } {
  if (error instanceof TaxonomyError) {
    return {
      status: taxonomyErrorStatus(error.code),
      message: taxonomyErrorMessage(error.code, error.postCount),
    };
  }
  throw error;
}
