import { PlayError } from '@hoopers-club/core/plays/errors';
import { describe, expect, it } from 'vitest';

import {
  playActionError,
  playErrorMessage,
  playErrorStatus,
  playIssueMessage,
} from './play-errors';

describe('play errors', () => {
  it('writes a French sentence for each code and each denial reason', () => {
    expect(playErrorMessage('conflict')).toContain('modifié par une autre personne');
    expect(playErrorMessage('document_has_issues')).toContain('brouillon');
    expect(playErrorMessage('forbidden', 'out_of_scope')).toBe(
      'Vous ne pouvez pas gérer les systèmes de ce périmètre.',
    );
    expect(playErrorMessage('forbidden')).toContain('droits nécessaires');
  });

  it('writes a French sentence for the problems about balls', () => {
    expect(playIssueMessage('player-holds-several-balls')).toBe(
      'Un joueur ne peut pas tenir plusieurs ballons en même temps.',
    );
    expect(playIssueMessage('unknown-entity-track')).toContain('ni à un joueur ni à un ballon');
    expect(playIssueMessage('malformed-play')).toBeUndefined();
  });

  it('maps a code to an HTTP status', () => {
    expect(playErrorStatus('conflict')).toBe(409);
    expect(playErrorStatus('forbidden')).toBe(403);
    expect(playErrorStatus('not_found')).toBe(404);
    expect(playErrorStatus('invalid_input')).toBe(422);
  });

  it('turns a play error into a status and a message, and rethrows anything else', () => {
    expect(playActionError(new PlayError('forbidden', 'not_own_draft'))).toEqual({
      status: 403,
      message: 'Un éditeur ne peut supprimer que ses propres brouillons.',
    });
    const bug = new Error('boom');
    expect(() => playActionError(bug)).toThrow(bug);
  });
});
