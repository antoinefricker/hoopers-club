import { emptyPlayDocument } from '@hoopers-club/core/plays/document';
import type { PlayRecord } from '@hoopers-club/core/plays/types';

import type { PlayFormValues } from './play-form';

/** The values of an empty form: a draft on the whole floor of a FIBA court, with no audience limit. */
export function emptyPlayValues(scope: string): PlayFormValues {
  return {
    title: '',
    document: emptyPlayDocument('fiba'),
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
    document: play.data,
    publicationStatus: play.publicationStatus,
    scope: play.scopeId ?? 'none',
    minRole: play.minRole,
    version: play.version,
  };
}
