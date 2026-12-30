import type { Role } from '@hoopers-club/core/access/types';
import { isPubliclyVisible } from '@hoopers-club/core/pages/rules';
import type { PublicationStatus } from '@hoopers-club/core/pages/types';

import { ROLE_LABELS } from '../access/roles';

/** What a person reads as the state of a page: the status, refined by the dates. */
export type PublicationState = 'draft' | 'published' | 'withdrawn' | 'scheduled' | 'expired';

export const PUBLICATION_STATE_LABELS: Record<PublicationState, string> = {
  draft: 'Brouillon',
  published: 'Publiée',
  withdrawn: 'Retirée',
  scheduled: 'Programmée',
  expired: 'Expirée',
};

/** The same labels for masculine content (an article): « Publié » rather than « Publiée ». */
export const PUBLICATION_STATE_LABELS_MASCULINE: Record<PublicationState, string> = {
  draft: 'Brouillon',
  published: 'Publié',
  withdrawn: 'Retiré',
  scheduled: 'Programmé',
  expired: 'Expiré',
};

type Publication = {
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | string | null;
  publicationEndDate: Date | string | null;
};

const asDate = (value: Date | string | null) => (value === null ? null : new Date(value));

/**
 * `published` is split into "Publiée" (public now), "Programmée" (the start date is ahead) and
 * "Expirée" (the end date has passed); a draft or withdrawn page keeps its status.
 */
export function publicationState(page: Publication, now: Date): PublicationState {
  if (page.publicationStatus !== 'published') return page.publicationStatus;
  const start = asDate(page.publicationStartDate);
  const end = asDate(page.publicationEndDate);
  if (
    isPubliclyVisible(
      { publicationStatus: 'published', publicationStartDate: start, publicationEndDate: end },
      now,
    )
  ) {
    return 'published';
  }
  return start && now < start ? 'scheduled' : 'expired';
}

/** "Tous les périmètres" is no scope: only global roles count. */
export function scopeLabel(scopeId: string | null, names: ReadonlyMap<string, string>): string {
  return scopeId === null ? 'Aucun périmètre' : (names.get(scopeId) ?? 'Périmètre supprimé');
}

/** The names of several scopes, comma separated; « Aucun périmètre » when there is none. */
export function scopeNames(
  scopeIds: readonly string[],
  names: ReadonlyMap<string, string>,
): string {
  return scopeIds.length === 0
    ? 'Aucun périmètre'
    : scopeIds.map((id) => names.get(id) ?? 'Périmètre supprimé').join(', ');
}

/** The audience of a page: "Public" for everyone, else the name of the role needed. */
export function audienceLabel(minRole: Role): string {
  return minRole === 'public' ? 'Public' : ROLE_LABELS[minRole];
}

const dateTime = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** `DD/MM/YYYY HH:mm` in Paris time. */
export function formatDateTime(value: Date | string): string {
  return dateTime.format(new Date(value)).replace(',', '');
}

/** "Du 01/09/2026 08:00 au 30/09/2026 18:00", or the half that exists, or an empty string. */
export function publicationWindow(page: Publication): string {
  const start = page.publicationStartDate;
  const end = page.publicationEndDate;
  if (start && end) return `Du ${formatDateTime(start)} au ${formatDateTime(end)}`;
  if (start) return `À partir du ${formatDateTime(start)}`;
  if (end) return `Jusqu’au ${formatDateTime(end)}`;
  return '';
}

/** A title turned into a slug suggestion: lowercase, no accents, single hyphens, 60 characters. */
export function suggestSlug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}
