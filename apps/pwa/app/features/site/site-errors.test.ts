import { SiteError, type SiteErrorCode } from '@hoopers-club/core/site/errors';
import { describe, expect, it } from 'vitest';

import { siteActionError, siteErrorMessage, siteErrorStatus } from './site-errors';

const CODES: SiteErrorCode[] = ['forbidden', 'invalid_input', 'header_image_not_public'];

describe('siteErrorMessage', () => {
  it('has a French sentence for every code', () => {
    for (const code of CODES) {
      const message = siteErrorMessage(code);
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/\.$/);
    }
    expect(new Set(CODES.map(siteErrorMessage)).size).toBe(CODES.length);
  });

  it('says that an image of the header must be public', () => {
    expect(siteErrorMessage('header_image_not_public')).toBe(
      'Les images de l’en-tête doivent être visibles par tout le monde : choisissez une image publique.',
    );
  });
});

describe('siteErrorStatus', () => {
  it.each<[SiteErrorCode, number]>([
    ['forbidden', 403],
    ['invalid_input', 422],
    ['header_image_not_public', 422],
  ])('maps %s to %i', (code, status) => {
    expect(siteErrorStatus(code)).toBe(status);
  });
});

describe('siteActionError', () => {
  it('turns a site error into a status and a message', () => {
    expect(siteActionError(new SiteError('forbidden'))).toEqual({
      status: 403,
      message: siteErrorMessage('forbidden'),
    });
  });

  it('throws anything else again', () => {
    const outage = new Error('database down');
    expect(() => siteActionError(outage)).toThrow(outage);
  });
});
