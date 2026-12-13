import { AccessError } from '@hoopers-club/core/access/errors';
import { scopeLabelSchema } from '@hoopers-club/core/access/schemas';
import { describe, expect, it } from 'vitest';
import { type ZodError } from 'zod';

import { accessErrorMessage, actionErrorMessage } from './access-errors';

describe('accessErrorMessage', () => {
  it.each([
    ['insufficient_role', "Vous n'avez pas les droits nécessaires pour cette action."],
    ['out_of_scope', 'Vous ne pouvez pas gérer ce rôle sur ce périmètre.'],
    ['self', 'Cette action est impossible sur votre propre compte.'],
    ['outranked', 'Cet utilisateur a un rôle supérieur au vôtre.'],
    ['invalid_assignment', 'Le rôle administrateur est toujours global.'],
    ['scope_name_taken', 'Un périmètre porte déjà cet identifiant.'],
    ['scope_label_taken', 'Un périmètre porte déjà ce libellé.'],
    ['last_admin', 'Impossible de retirer le dernier administrateur.'],
    ['email_in_use', 'Cette adresse email appartient déjà à un compte.'],
  ] as const)('says %s in French', (code, message) => {
    expect(accessErrorMessage(new AccessError(code))).toBe(message);
  });

  it('says what still uses a scope that cannot be deleted', () => {
    const message = accessErrorMessage(
      new AccessError('scope_in_use', {
        assignments: 2,
        invitations: 1,
        images: 0,
        blockTypeRules: 0,
        pages: 0,
        posts: 0,
      }),
    );

    expect(message).toBe(
      'Ce périmètre est encore utilisé. Il reste 2 attributions de rôle et 1 invitation en attente : retirez-les avant de le supprimer.',
    );
  });

  it('uses the singular and leaves out what is not used', () => {
    expect(
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 1,
          invitations: 0,
          images: 0,
          blockTypeRules: 0,
          pages: 0,
          posts: 0,
        }),
      ),
    ).toContain('Il reste 1 attribution de rôle :');
    expect(
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 0,
          invitations: 3,
          images: 0,
          blockTypeRules: 0,
          pages: 0,
          posts: 0,
        }),
      ),
    ).toContain('Il reste 3 invitations en attente :');
  });

  it('counts the images that still use a scope', () => {
    const message = (images: number) =>
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 1,
          invitations: 0,
          images,
          blockTypeRules: 0,
          pages: 0,
          posts: 0,
        }),
      );

    expect(message(1)).toContain('Il reste 1 attribution de rôle et 1 image :');
    expect(message(3)).toContain('Il reste 1 attribution de rôle et 3 images :');
    expect(
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 0,
          invitations: 0,
          images: 2,
          blockTypeRules: 0,
          pages: 0,
          posts: 0,
        }),
      ),
    ).toContain('Il reste 2 images :');
  });

  it('lists three kinds of use with commas and a final "et"', () => {
    const message = accessErrorMessage(
      new AccessError('scope_in_use', {
        assignments: 2,
        invitations: 1,
        images: 3,
        blockTypeRules: 0,
        pages: 0,
        posts: 0,
      }),
    );

    expect(message).toContain(
      'Il reste 2 attributions de rôle, 1 invitation en attente et 3 images :',
    );
  });

  it('counts the block type rules that still use a scope', () => {
    const message = (blockTypeRules: number) =>
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 0,
          invitations: 0,
          images: 0,
          blockTypeRules,
          pages: 0,
          posts: 0,
        }),
      );

    expect(message(1)).toContain('Il reste 1 règle de type de bloc :');
    expect(message(2)).toContain('Il reste 2 règles de types de blocs :');
    expect(
      accessErrorMessage(
        new AccessError('scope_in_use', {
          assignments: 1,
          invitations: 1,
          images: 2,
          blockTypeRules: 3,
          pages: 0,
          posts: 0,
        }),
      ),
    ).toContain(
      'Il reste 1 attribution de rôle, 1 invitation en attente, 2 images et 3 règles de types de blocs :',
    );
  });

  it('has a message for every code', () => {
    const codes = [
      'insufficient_role',
      'out_of_scope',
      'self',
      'outranked',
      'invalid_assignment',
      'user_not_found',
      'scope_not_found',
      'scope_name_taken',
      'scope_label_taken',
      'scope_in_use',
      'assignment_not_found',
      'last_admin',
      'invitation_not_found',
      'invitation_invalid',
      'invitation_pending',
      'email_in_use',
    ] as const;

    for (const code of codes) {
      expect(accessErrorMessage(new AccessError(code))).toMatch(/\S/);
    }
  });
});

describe('actionErrorMessage', () => {
  it('translates an access error', () => {
    expect(actionErrorMessage(new AccessError('scope_name_taken'))).toBe(
      'Un périmètre porte déjà cet identifiant.',
    );
  });

  it('uses the first validation message', () => {
    const result = scopeLabelSchema.safeParse('   ');
    expect(result.success).toBe(false);

    expect(actionErrorMessage((result as { error: ZodError }).error)).toBe('Saisissez un libellé.');
  });

  it('throws anything unexpected again', () => {
    const failure = new Error('database is down');

    expect(() => actionErrorMessage(failure)).toThrow(failure);
  });
});
