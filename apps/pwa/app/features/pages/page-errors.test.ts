import { LayoutError } from '@hoopers-club/core/layouts/errors';
import { PageError, type PageErrorCode } from '@hoopers-club/core/pages/errors';
import { describe, expect, it } from 'vitest';

import { pageActionError, pageErrorMessage, pageErrorStatus } from './page-errors';

const CODES: PageErrorCode[] = [
  'not_found',
  'forbidden',
  'conflict',
  'slug_taken',
  'invalid_slug',
  'reserved_slug',
  'max_depth',
  'has_children',
  'home_page',
  'invalid_publication_dates',
  'seo_image_not_public',
  'seo_image_out_of_scope',
  'invalid_parent',
  'invalid_position',
  'invalid_input',
];

describe('pageErrorMessage', () => {
  it('has a French sentence for every code', () => {
    for (const code of CODES) {
      const message = pageErrorMessage(code, 'insufficient_role');
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/[.»]$/);
    }
  });

  it('gives a different sentence for each reason a rule refused', () => {
    const reasons = [
      'insufficient_role',
      'out_of_scope',
      'above_own_rank',
      'max_depth',
      'home_page',
      'not_own_draft',
    ] as const;
    expect(new Set(reasons.map((reason) => pageErrorMessage('forbidden', reason))).size).toBe(
      reasons.length,
    );
  });

  it('falls back to the missing role when a refusal has no reason', () => {
    expect(pageErrorMessage('forbidden')).toBe(pageErrorMessage('forbidden', 'insufficient_role'));
  });
});

describe('pageErrorStatus', () => {
  it('uses 409, 403 and 404 for a conflict, a refusal and a missing page, and 422 otherwise', () => {
    expect(pageErrorStatus('conflict')).toBe(409);
    expect(pageErrorStatus('forbidden')).toBe(403);
    expect(pageErrorStatus('not_found')).toBe(404);
    expect(pageErrorStatus('slug_taken')).toBe(422);
    expect(pageErrorStatus('invalid_position')).toBe(422);
    expect(pageErrorStatus('invalid_input')).toBe(422);
    expect(pageErrorStatus('locked_block')).toBe(422);
  });
});

describe('pageActionError', () => {
  it('turns a page error into a status and a message', () => {
    expect(pageActionError(new PageError('slug_taken'))).toEqual({
      status: 422,
      message: 'Une autre page utilise déjà cette adresse.',
    });
    expect(pageActionError(new PageError('forbidden', 'out_of_scope'))).toEqual({
      status: 403,
      message: 'Vous ne pouvez pas gérer les pages de ce périmètre.',
    });
  });

  it('turns a layout error into a message and hands the code to the editor', () => {
    const result = pageActionError(new LayoutError('conflict'));

    expect(result.status).toBe(409);
    expect(result.message).toMatch(/modifiée par une autre personne/);
    expect(result.layoutError).toEqual({ code: 'conflict' });
    expect(pageActionError(new LayoutError('forbidden', 'above_own_rank')).layoutError).toEqual({
      code: 'forbidden',
      reason: 'above_own_rank',
    });
  });

  it('tells a person whose list is out of date to reload it', () => {
    expect(pageActionError(new PageError('invalid_position'))).toEqual({
      status: 422,
      message: 'La liste a changé : rechargez la page et recommencez.',
    });
  });

  it('throws what it does not know', () => {
    const outage = new Error('database down');
    expect(() => pageActionError(outage)).toThrow(outage);
  });
});
