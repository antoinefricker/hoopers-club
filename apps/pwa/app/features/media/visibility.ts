import type { Role } from '@hoopers-club/core/access/types';

/** Who may see an image, from the widest audience to the narrowest. */
export const VISIBILITY_OPTIONS: { value: Role; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'viewer', label: 'Comptes connectés' },
  { value: 'member', label: 'Membres et au-dessus' },
  { value: 'editor', label: 'Éditeurs et au-dessus' },
  { value: 'manager', label: 'Gestionnaires et au-dessus' },
  { value: 'admin', label: 'Administrateurs' },
];

/** New images are kept for signed-in accounts: making one public is a choice. */
export const DEFAULT_MIN_ROLE: Role = 'viewer';

export function visibilityLabel(minRole: Role): string {
  return VISIBILITY_OPTIONS.find((option) => option.value === minRole)?.label ?? minRole;
}
