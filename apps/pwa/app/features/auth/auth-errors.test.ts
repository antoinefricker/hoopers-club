import { describe, expect, it } from 'vitest';

import { authErrorMessage } from './auth-errors';

describe('authErrorMessage', () => {
  it.each([
    ['INVALID_EMAIL_OR_PASSWORD', 'Adresse email ou mot de passe incorrect.'],
    ['INVALID_OTP', 'Ce code est incorrect.'],
    ['OTP_EXPIRED', 'Ce code a expiré. Demandez-en un nouveau.'],
    ['TOO_MANY_ATTEMPTS', 'Trop de tentatives avec ce code. Demandez-en un nouveau.'],
    ['INVALID_TOKEN', 'Ce lien est invalide ou a expiré. Faites une nouvelle demande.'],
    ['PASSWORD_TOO_SHORT', 'Le mot de passe doit contenir au moins 12 caractères.'],
    ['INVALID_PASSWORD', 'Le mot de passe actuel est incorrect.'],
  ])('translates %s', (code, message) => {
    expect(authErrorMessage({ code })).toBe(message);
  });

  it('explains rate limiting whatever the code', () => {
    expect(authErrorMessage({ status: 429, code: 'WHATEVER' })).toBe(
      'Trop de tentatives. Réessayez dans quelques instants.',
    );
  });

  it.each([{ code: 'SOMETHING_NEW' }, {}, null, undefined])(
    'falls back to a generic French message for %j',
    (error) => {
      expect(authErrorMessage(error)).toBe(
        'Une erreur est survenue. Réessayez dans quelques instants.',
      );
    },
  );
});
