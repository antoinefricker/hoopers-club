// @vitest-environment node
import { listFeedPosts, listSitemapEntries } from '@hoopers-club/core/posts/queries.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loader as rssLoader } from '../../app/routes/rss[.]xml';
import { loader as sitemapLoader } from '../../app/routes/sitemap[.]xml';

vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/site/queries.server', () => ({ getSiteSettings: vi.fn() }));
vi.mock('@hoopers-club/core/posts/queries.server', () => ({
  listFeedPosts: vi.fn(),
  listSitemapEntries: vi.fn(),
}));

const request = (path: string) =>
  ({ request: new Request(`https://club.example${path}`) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSiteSettings).mockResolvedValue({ title: 'Les Hoopers' } as never);
});

describe('RSS route', () => {
  it('answers RSS in UTF-8 with absolute links built on the origin of the request', async () => {
    vi.mocked(listFeedPosts).mockResolvedValue([
      {
        slug: 'victoire',
        title: 'Victoire',
        summary: null,
        publishedAt: new Date('2026-12-01T10:00:00Z'),
        categories: [],
        tags: [],
      },
    ]);

    const response = (await rssLoader(request('/rss.xml'))) as Response;
    const body = await response.text();

    expect(response.headers.get('Content-Type')).toBe('application/rss+xml; charset=utf-8');
    expect(listFeedPosts).toHaveBeenCalledWith({ marker: 'db' }, expect.any(Date));
    expect(body).toContain('<title>Les Hoopers</title>');
    expect(body).toContain('<link>https://club.example/blog/victoire</link>');
  });
});

describe('sitemap route', () => {
  it('answers XML in UTF-8 with what a visitor can read', async () => {
    vi.mocked(listSitemapEntries).mockResolvedValue({
      pages: [{ path: 'club', updatedAt: new Date('2026-11-01T00:00:00Z') }],
      posts: [{ slug: 'victoire', updatedAt: new Date('2026-12-02T00:00:00Z') }],
    });

    const response = (await sitemapLoader(request('/sitemap.xml'))) as Response;
    const body = await response.text();

    expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    expect(listSitemapEntries).toHaveBeenCalledWith({ marker: 'db' }, expect.any(Date));
    expect(body.match(/<url>/g)).toHaveLength(4);
    expect(body).toContain('<loc>https://club.example/blog/victoire</loc>');
  });
});
