import { describe, expect, it } from 'vitest';

import { pageMeta } from './seo';

const seo = (overrides = {}) => ({
  title: 'Nos équipes',
  description: 'Toutes les équipes du club',
  imageUrl: 'https://cdn.example/1600.jpg',
  ...overrides,
});

describe('pageMeta', () => {
  it('sets the title with the site name, the description and the Open Graph tags', () => {
    const tags = pageMeta({ seo: seo(), restricted: false });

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
    const tags = pageMeta({ seo: seo(), restricted: false });

    expect(tags).toContainEqual({ property: 'og:image', content: 'https://cdn.example/1600.jpg' });
    expect(tags).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' });
  });

  it('leaves out the image and the description when there are none, with a small Twitter card', () => {
    const tags = pageMeta({ seo: seo({ imageUrl: null, description: null }), restricted: false });

    expect(tags.some((tag) => 'property' in tag && tag.property === 'og:image')).toBe(false);
    expect(tags.some((tag) => 'name' in tag && tag.name === 'description')).toBe(false);
    expect(tags.some((tag) => 'property' in tag && tag.property === 'og:description')).toBe(false);
    expect(tags).toContainEqual({ name: 'twitter:card', content: 'summary' });
  });

  it('asks search engines to skip a page that is not public to everyone', () => {
    expect(pageMeta({ seo: seo(), restricted: true })).toContainEqual({
      name: 'robots',
      content: 'noindex',
    });
    expect(
      pageMeta({ seo: seo(), restricted: false }).some(
        (tag) => 'name' in tag && tag.name === 'robots',
      ),
    ).toBe(false);
  });
});
