import { MediaError, type MediaErrorCode } from '@hoopers-club/core/media/errors';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { mediaActionError, mediaErrorMessage, mediaErrorStatus } from './media-errors';

const CODES: MediaErrorCode[] = [
  'empty',
  'too_large',
  'unsupported_format',
  'unreadable_image',
  'too_many_pixels',
  'alt_required',
  'alt_too_long',
  'not_found',
  'scope_not_found',
  'in_use',
  'used_by_lower_block',
  'used_by_page',
  'used_by_post',
  'used_by_site',
  'forbidden',
  'storage_failed',
];

describe('mediaErrorMessage', () => {
  it('has a French message for every code', () => {
    for (const code of CODES) {
      const message = mediaErrorMessage(new MediaError(code, 'insufficient_role'));

      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/[.»]$/);
    }
  });

  it('says when a page uses the image as its SEO image', () => {
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 0, 2))).toBe(
      "Cette image est l'image de partage de 2 pages : retirez-la de ces pages avant de la supprimer.",
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 3, 1))).toBe(
      'Cette image est utilisée dans 3 blocs et comme image de partage de 1 page : retirez-la avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('used_by_page', undefined, undefined, 1))).toBe(
      "Cette image est l'image de partage de 1 page : elle doit rester publique.",
    );
    expect(mediaErrorStatus(new MediaError('used_by_page'))).toBe(409);
  });

  it('says when the header of the site uses the image', () => {
    expect(mediaErrorMessage(new MediaError('used_by_site'))).toBe(
      'Cette image est utilisée dans l’en-tête du site : elle doit rester publique.',
    );
    expect(mediaErrorStatus(new MediaError('used_by_site'))).toBe(409);
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 0, 0, true))).toBe(
      'Cette image est utilisée dans l’en-tête du site : retirez-la de l’en-tête avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 2, 0, true))).toBe(
      'Cette image est utilisée dans 2 blocs et dans l’en-tête du site : retirez-la avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 0, 1, true))).toBe(
      'Cette image est utilisée comme image de partage de 1 page et dans l’en-tête du site : retirez-la avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 3, 2, true))).toBe(
      'Cette image est utilisée dans 3 blocs, comme image de partage de 2 pages et dans l’en-tête du site : retirez-la avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 0, 0, false, 1))).toBe(
      "Cette image est l'image de partage de 1 article : retirez-la de cet article avant de la supprimer.",
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 0, 2, false, 3))).toBe(
      "Cette image est l'image de partage de 2 pages et 3 articles : retirez-la de ces contenus avant de la supprimer.",
    );
    expect(
      mediaErrorMessage(
        new MediaError('used_by_post', undefined, undefined, undefined, undefined, 2),
      ),
    ).toBe("Cette image est l'image de partage de 2 articles : elle doit rester publique.");
  });

  it('says what is wrong with a file in words an editor understands', () => {
    expect(mediaErrorMessage(new MediaError('too_large'))).toBe('Le fichier dépasse 10 Mo.');
    expect(mediaErrorMessage(new MediaError('unsupported_format'))).toBe(
      'Format non pris en charge : utilisez une image JPG, PNG ou WebP.',
    );
    expect(mediaErrorMessage(new MediaError('alt_required'))).toBe(
      'Saisissez un texte alternatif.',
    );
  });

  it('gives a different message for each reason a rule refused', () => {
    const messages = (['insufficient_role', 'out_of_scope', 'not_uploader'] as const).map(
      (reason) => mediaErrorMessage(new MediaError('forbidden', reason)),
    );

    expect(new Set(messages).size).toBe(3);
  });
});

describe('the messages about images that blocks use', () => {
  it('says how many blocks use the image, in the singular and the plural', () => {
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 1))).toBe(
      'Cette image est utilisée dans 1 bloc : retirez-la des mises en page avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('in_use', undefined, 3))).toBe(
      'Cette image est utilisée dans 3 blocs : retirez-la des mises en page avant de la supprimer.',
    );
    expect(mediaErrorMessage(new MediaError('used_by_lower_block', undefined, 2))).toBe(
      'Cette image est utilisée dans 2 blocs visibles par un rôle plus bas : elle ne peut pas être restreinte davantage.',
    );
    expect(mediaErrorMessage(new MediaError('used_by_lower_block', undefined, 1))).toBe(
      'Cette image est utilisée dans 1 bloc visible par un rôle plus bas : elle ne peut pas être restreinte davantage.',
    );
  });

  it('still answers when the number of blocks is not known', () => {
    expect(mediaErrorMessage(new MediaError('in_use'))).toBe(
      'Cette image est utilisée dans des blocs : retirez-la des mises en page avant de la supprimer.',
    );
  });
});

describe('mediaErrorStatus', () => {
  it.each<[MediaErrorCode, number]>([
    ['empty', 400],
    ['unreadable_image', 400],
    ['too_many_pixels', 400],
    ['alt_required', 400],
    ['alt_too_long', 400],
    ['scope_not_found', 400],
    ['in_use', 409],
    ['used_by_lower_block', 409],
    ['forbidden', 403],
    ['not_found', 404],
    ['too_large', 413],
    ['unsupported_format', 415],
    ['storage_failed', 502],
  ])('maps %s to %i', (code, status) => {
    expect(mediaErrorStatus(new MediaError(code))).toBe(status);
  });
});

describe('mediaActionError', () => {
  it('turns a media error into a status and a message for the form', () => {
    expect(mediaActionError(new MediaError('too_large'))).toEqual({
      status: 413,
      message: 'Le fichier dépasse 10 Mo.',
    });
  });

  it('turns a validation error into a 400 with its first message', () => {
    const error = z.string({ error: 'Choisissez qui peut voir cette image.' }).safeParse(1).error!;

    expect(mediaActionError(error)).toEqual({
      status: 400,
      message: 'Choisissez qui peut voir cette image.',
    });
  });

  it('throws anything else again: it is a bug or an outage', () => {
    const bug = new Error('connection refused');

    expect(() => mediaActionError(bug)).toThrow(bug);
  });
});
