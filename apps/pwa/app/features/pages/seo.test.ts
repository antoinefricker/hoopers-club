import { describe, expect, it } from 'vitest';

import { FALLBACK_SITE_TITLE, pageMeta, PUBLIC_LAYOUT_ROUTE_ID, siteTitleOf } from './seo';

const seo = (overrides = {}) => ({
  title: 'Nos équipes',
  description: 'Toutes les équipes du club',
  imageUrl: 'https://cdn.example/1600.jpg',
  ...overrides,
});

describe('pageMeta', () => {
  it('uses the title of the site that it is given, in the tab and in og:site_name', () => {
    const tags = pageMeta({ seo: seo(), restricted: false }, 'Les Hoopers');

    expect(tags).toContainEqual({ title: 'Nos équipes – Les Hoopers' });
    expect(tags).toContainEqual({ property: 'og:site_name', content: 'Les Hoopers' });
    expect(JSON.stringify(tags)).not.toContain('HoopersClub');
  });

  it('sets the title with the site title, the description and the Open Graph tags', () => {
    const tags = pageMeta({ seo: seo(), restricted: false }, 'HoopersClub');

    expect(tags).toContainEqual({ title: 'Nos équipes – HoopersClub' });
    expect(tags).toContainEqual({ name: 'description', content: 'Toutes les équipes du club' });
    expect(tags).toContainEqual({ property: 'og:title', content: 'Nos équipes' });
    expect(tags).toContainEqual({
      property: 'og:description',
      content: 'Toutes les équipes du club',
    });
    expect(tags).toContainEqual({ property: 'og:site_name', content: 'HoopersClub' });
  });

  it('adds the image and the large Twitter card when there is an image', () => {
    const tags = pageMeta({ seo: seo(), restricted: false }, 'HoopersClub');

    expect(tags).toContainEqual({ property: 'og:image', content: 'https://cdn.example/1600.jpg' });
    expect(tags).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' });
  });

  it('leaves out the image and the description when there are none, with a small Twitter card', () => {
    const tags = pageMeta(
      { seo: seo({ imageUrl: null, description: null }), restricted: false },
      'HoopersClub',
    );

    expect(tags.some((tag) => 'property' in tag && tag.property === 'og:image')).toBe(false);
    expect(tags.some((tag) => 'name' in tag && tag.name === 'description')).toBe(false);
    expect(tags.some((tag) => 'property' in tag && tag.property === 'og:description')).toBe(false);
    expect(tags).toContainEqual({ name: 'twitter:card', content: 'summary' });
  });

  it('asks search engines to skip a page that is not public to everyone', () => {
    expect(pageMeta({ seo: seo(), restricted: true }, 'HoopersClub')).toContainEqual({
      name: 'robots',
      content: 'noindex',
    });
    expect(
      pageMeta({ seo: seo(), restricted: false }, 'HoopersClub').some(
        (tag) => 'name' in tag && tag.name === 'robots',
      ),
    ).toBe(false);
  });
});

describe('siteTitleOf', () => {
  const layout = (title: unknown) => ({
    id: PUBLIC_LAYOUT_ROUTE_ID,
    loaderData: { site: { title } },
  });

  it('reads the title from the data of the public layout', () => {
    expect(
      siteTitleOf([{ id: 'root' }, layout('Les Hoopers'), { id: 'routes/_public._index' }]),
    ).toBe('Les Hoopers');
  });

  it.each([
    ['no matches', undefined],
    ['no public layout', [{ id: 'root', loaderData: {} }]],
    ['a layout that did not load', [{ id: PUBLIC_LAYOUT_ROUTE_ID }]],
    ['an empty title', [layout('')]],
    ['a title that is not text', [layout(12)]],
    ['a hole in the matches', [undefined]],
  ])('falls back to the title of a fresh install with %s', (_name, matches) => {
    expect(siteTitleOf(matches)).toBe(FALLBACK_SITE_TITLE);
    expect(FALLBACK_SITE_TITLE).toBe('HoopersClub');
  });
});
