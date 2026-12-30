import { LayoutError } from '@hoopers-club/core/layouts/errors';
import {
  PostError,
  type PostErrorCode,
  TaxonomyError,
  type TaxonomyErrorCode,
} from '@hoopers-club/core/posts/errors';
import { describe, expect, it } from 'vitest';

import {
  postActionError,
  postErrorMessage,
  postErrorStatus,
  taxonomyActionError,
  taxonomyErrorMessage,
  taxonomyErrorStatus,
} from './post-errors';

const POST_CODES: PostErrorCode[] = [
  'not_found',
  'forbidden',
  'conflict',
  'slug_taken',
  'invalid_slug',
  'invalid_publication_dates',
  'seo_image_not_public',
  'seo_image_out_of_scope',
  'invalid_category',
  'invalid_tag',
  'too_many_categories',
  'too_many_tags',
  'invalid_input',
];

describe('postErrorMessage', () => {
  it('has a French sentence for every code', () => {
    for (const code of POST_CODES) expect(postErrorMessage(code)).toMatch(/\S/);
  });

  it('says why a rule refused', () => {
    expect(postErrorMessage('forbidden', 'out_of_scope')).toBe(
      'Vous ne pouvez pas gérer les articles de ce périmètre.',
    );
    expect(postErrorMessage('forbidden', 'above_own_rank')).toMatch(/rôle supérieur/);
    expect(postErrorMessage('forbidden', 'not_own_draft')).toMatch(/propres brouillons/);
    expect(postErrorMessage('forbidden')).toMatch(/droits nécessaires/);
  });
});

describe('postErrorStatus', () => {
  it('maps conflicts, refusals and missing posts, and treats the rest as invalid input', () => {
    expect(postErrorStatus('conflict')).toBe(409);
    expect(postErrorStatus('forbidden')).toBe(403);
    expect(postErrorStatus('not_found')).toBe(404);
    expect(postErrorStatus('slug_taken')).toBe(422);
    expect(postErrorStatus('invalid_publication_dates')).toBe(422);
  });
});

describe('postActionError', () => {
  it('turns a post error into a status and a message', () => {
    expect(postActionError(new PostError('slug_taken'))).toEqual({
      status: 422,
      message: 'Un autre article utilise déjà cette adresse.',
    });
    expect(postActionError(new PostError('forbidden', 'out_of_scope')).status).toBe(403);
  });

  it('turns a layout error into a message and the code the editor shows', () => {
    const result = postActionError(new LayoutError('conflict'));
    expect(result.status).toBe(409);
    expect(result.layoutError).toEqual({ code: 'conflict' });
  });

  it('throws what it does not know again', () => {
    const bug = new Error('boom');
    expect(() => postActionError(bug)).toThrow(bug);
  });
});

describe('taxonomy errors', () => {
  const codes: TaxonomyErrorCode[] = [
    'not_found',
    'forbidden',
    'slug_taken',
    'label_taken',
    'in_use',
    'invalid_input',
  ];

  it('has a French sentence and a status for every code', () => {
    for (const code of codes) {
      expect(taxonomyErrorMessage(code, 1)).toMatch(/\S/);
      expect(taxonomyErrorStatus(code)).toBeGreaterThanOrEqual(400);
    }
  });

  it('says how many posts use a category that cannot be deleted', () => {
    expect(taxonomyErrorMessage('in_use', 1)).toBe(
      'Cette catégorie est utilisée par 1 article : retirez-la de cet article avant de la supprimer.',
    );
    expect(taxonomyErrorMessage('in_use', 3)).toBe(
      'Cette catégorie est utilisée par 3 articles : retirez-la de ces articles avant de la supprimer.',
    );
    expect(taxonomyErrorMessage('in_use')).toMatch(/utilisée par des articles/);
  });

  it('maps the statuses and rethrows what it does not know', () => {
    expect(taxonomyErrorStatus('in_use')).toBe(409);
    expect(taxonomyErrorStatus('forbidden')).toBe(403);
    expect(taxonomyErrorStatus('not_found')).toBe(404);
    expect(taxonomyActionError(new TaxonomyError('label_taken'))).toEqual({
      status: 422,
      message: 'Un autre élément du même type porte déjà ce nom.',
    });
    const bug = new Error('boom');
    expect(() => taxonomyActionError(bug)).toThrow(bug);
  });
});
