import { describe, expect, it } from 'vitest';

import {
  audienceLabel,
  formatDateTime,
  publicationState,
  publicationWindow,
  scopeLabel,
  suggestSlug,
} from './publication';

const NOW = new Date('2026-12-10T12:00:00Z');
const page = (
  publicationStatus: 'draft' | 'published' | 'withdrawn',
  start: string | null = null,
  end: string | null = null,
) => ({
  publicationStatus,
  publicationStartDate: start ? new Date(start) : null,
  publicationEndDate: end ? new Date(end) : null,
});

describe('publicationState', () => {
  it.each([
    ['a draft', page('draft'), 'draft'],
    ['a draft with dates', page('draft', '2026-12-01T00:00:00Z'), 'draft'],
    ['a withdrawn page', page('withdrawn'), 'withdrawn'],
    ['a published page with no dates', page('published'), 'published'],
    [
      'a published page inside its dates',
      page('published', '2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z'),
      'published',
    ],
    [
      'a published page that has not started',
      page('published', '2026-12-20T00:00:00Z'),
      'scheduled',
    ],
    [
      'a published page whose end has passed',
      page('published', null, '2026-12-05T00:00:00Z'),
      'expired',
    ],
    [
      'a published page ending exactly now',
      page('published', null, '2026-12-10T12:00:00Z'),
      'expired',
    ],
  ])('reads %s', (_label, input, expected) => {
    expect(publicationState(input, NOW)).toBe(expected);
  });

  it('accepts dates that came through JSON as strings', () => {
    expect(
      publicationState(
        {
          publicationStatus: 'published',
          publicationStartDate: '2026-12-20T00:00:00.000Z',
          publicationEndDate: null,
        },
        NOW,
      ),
    ).toBe('scheduled');
  });
});

describe('labels', () => {
  it('names the audience and the scope', () => {
    expect(audienceLabel('public')).toBe('Public');
    expect(audienceLabel('member')).toBe('Membre et plus');
    const names = new Map([['s1', 'Jeunes']]);
    expect(scopeLabel(null, names)).toBe('Aucun périmètre');
    expect(scopeLabel('s1', names)).toBe('Jeunes');
    expect(scopeLabel('gone', names)).toBe('Périmètre supprimé');
  });

  it('formats dates as DD/MM/YYYY HH:mm in Paris time', () => {
    expect(formatDateTime(new Date('2026-12-10T12:30:00Z'))).toBe('10/12/2026 13:30');
    expect(formatDateTime('2026-07-01T10:00:00Z')).toBe('01/07/2026 12:00');
  });

  it('describes the window of a page', () => {
    expect(publicationWindow(page('published'))).toBe('');
    expect(publicationWindow(page('published', '2026-12-10T12:00:00Z'))).toBe(
      'À partir du 10/12/2026 13:00',
    );
    expect(publicationWindow(page('published', null, '2026-12-31T12:00:00Z'))).toBe(
      'Jusqu’au 31/12/2026 13:00',
    );
    expect(
      publicationWindow(page('published', '2026-12-10T12:00:00Z', '2026-12-31T12:00:00Z')),
    ).toBe('Du 10/12/2026 13:00 au 31/12/2026 13:00');
  });
});

describe('suggestSlug', () => {
  it.each([
    ['Notre équipe', 'notre-equipe'],
    ['  Tournoi  d’été 2026 !  ', 'tournoi-d-ete-2026'],
    ['À propos', 'a-propos'],
    ['---', ''],
    ['', ''],
    ['x'.repeat(80), 'x'.repeat(60)],
    [`${'a'.repeat(59)} b`, 'a'.repeat(59)],
  ])('turns %j into %j', (title, slug) => {
    expect(suggestSlug(title)).toBe(slug);
  });
});
