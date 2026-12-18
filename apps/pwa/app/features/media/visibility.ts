import type { Role } from '@hoopers-club/core/access/types';

import { audienceLabel } from '../pages/publication';

/** Who may see an image, from the widest audience to the narrowest, named by the role alone. */
export const VISIBILITY_OPTIONS: { value: Role; label: string }[] = (
  ['public', 'viewer', 'member', 'editor', 'manager', 'admin'] as const
).map((value) => ({ value, label: audienceLabel(value) }));

/** New images are kept for signed-in accounts: making one public is a choice. */
export const DEFAULT_MIN_ROLE: Role = 'viewer';

export function visibilityLabel(minRole: Role): string {
  return VISIBILITY_OPTIONS.find((option) => option.value === minRole)?.label ?? minRole;
}

/**
 * The labels of the library filter. The filter keeps the images whose minimum role is exactly
 * this one, so the labels name the level alone: "et au-dessus" would suggest every image that
 * someone of this role can see.
 */
export const VISIBILITY_FILTER_OPTIONS: { value: Role; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'viewer', label: 'Compte connecté' },
  { value: 'member', label: 'Membre' },
  { value: 'editor', label: 'Éditeur' },
  { value: 'manager', label: 'Gestionnaire' },
  { value: 'admin', label: 'Administrateur' },
];
