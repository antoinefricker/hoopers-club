import { MenuError, type MenuErrorCode } from '@hoopers-club/core/menus/errors';

const messages: Record<MenuErrorCode, string> = {
  forbidden: 'Seuls les gestionnaires et les administrateurs peuvent modifier les menus.',
  not_found: 'Ce menu n’existe pas.',
  invalid_input: 'Les informations saisies ne sont pas valides.',
  invalid_tree:
    'Ce menu n’est pas valide : il peut avoir deux niveaux au plus et 50 éléments au plus.',
  unknown_page: 'Une des pages choisies n’existe plus : choisissez-en une autre.',
  unknown_post: 'Un des articles choisis n’existe plus : choisissez-en un autre.',
  version_conflict:
    'Ce menu a été modifié par une autre personne. Rechargez la page pour voir ses changements ; vos modifications ne sont pas enregistrées.',
};

/** The French sentence for a menu error. */
export function menuErrorMessage(code: MenuErrorCode): string {
  return messages[code];
}

/** The HTTP status of the answer to a refused save. */
export function menuErrorStatus(code: MenuErrorCode): number {
  switch (code) {
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    case 'version_conflict':
      return 409;
    default:
      return 422;
  }
}

/**
 * Turns what the mutation threw into a status and a message for the screen. A `MenuError` is
 * expected; anything else is a bug or an outage and is thrown again.
 */
export function menuActionError(error: unknown): { status: number; message: string } {
  if (error instanceof MenuError) {
    return { status: menuErrorStatus(error.code), message: menuErrorMessage(error.code) };
  }
  throw error;
}
