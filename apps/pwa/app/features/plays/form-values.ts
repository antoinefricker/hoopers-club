import type { PlayRecord } from '@hoopers-club/core/plays/types';

import type { PlayFormValues } from './play-form';

/** The values of an empty form: a draft on the whole floor of a FIBA court, with no audience limit. */
export function emptyPlayValues(scope: string): PlayFormValues {
  return {
    title: '',
    court: 'fiba',
    extent: 'full',
    publicationStatus: 'draft',
    scope,
    minRole: 'public',
    version: 1,
  };
}

/** The values of the form of a play that exists. */
export function playFormValues(play: PlayRecord): PlayFormValues {
  return {
    title: play.title,
    court: play.court,
    extent: play.extent,
    publicationStatus: play.publicationStatus,
    scope: play.scopeId ?? 'none',
    minRole: play.minRole,
    version: play.version,
  };
}
