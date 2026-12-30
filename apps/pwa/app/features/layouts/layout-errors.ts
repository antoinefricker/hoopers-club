import type { LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import type { LayoutDenialReason } from '@hoopers-club/core/layouts/rules';

const messages: Record<Exclude<LayoutErrorCode, 'forbidden'>, string> = {
  not_found: "Cette mise en page n'existe plus.",
  conflict:
    'Cette mise en page a été modifiée par une autre personne. Rechargez la page pour voir ses changements.',
  unknown_block_type: "Un des blocs a un type qui n'existe pas.",
  block_type_disabled: "Ce type de bloc n'est pas disponible ici.",
  invalid_block_data: 'Le contenu d’un des blocs n’est pas valide.',
  too_many_blocks: 'Une mise en page ne peut pas contenir plus de 50 blocs.',
  duplicate_block_id: 'Deux blocs ont le même identifiant : rechargez la page et recommencez.',
  image_out_of_scope:
    'Une galerie utilise une image réservée à d’autres périmètres que ceux de ce contenu.',
  image_not_allowed:
    'Une galerie utilise une image qui n’existe plus, que vous ne pouvez pas voir ou qui est visible par un rôle supérieur à celui du bloc.',
  locked_block: 'Un bloc réservé à un rôle supérieur au vôtre ne peut pas être modifié.',
  duplicate_rule: 'Cette règle existe déjà.',
  invalid_rule:
    'Cette règle n’est pas valide : vérifiez le type de bloc, le périmètre et le rôle choisis.',
};

const forbidden: Record<LayoutDenialReason, string> = {
  insufficient_role: "Vous n'avez pas les droits nécessaires pour modifier cette mise en page.",
  out_of_scope: 'Vous ne pouvez pas modifier une mise en page de ce périmètre.',
  above_own_rank: 'Vous ne pouvez pas réserver un bloc à un rôle supérieur au vôtre.',
};

/** The French sentence for the code of a layout error, shown above the editor. */
export function layoutErrorMessage(code: LayoutErrorCode, reason?: LayoutDenialReason): string {
  if (code === 'forbidden') return forbidden[reason ?? 'insufficient_role'];
  return messages[code];
}

/** The HTTP status of an answer to a refused layout action. */
export function layoutErrorStatus(code: LayoutErrorCode): number {
  switch (code) {
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    case 'conflict':
    case 'duplicate_rule':
      return 409;
    default:
      return 422;
  }
}
