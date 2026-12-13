import type { RssPost } from '@hoopers-club/core/posts/types';
import { describe, expect, it } from 'vitest';

import { buildRss, buildSitemap, escapeXml, originOf, rfc822 } from './feeds';

const post = (overrides: Partial<RssPost> = {}): RssPost => ({
  slug: 'victoire-u13',
  title: 'Victoire des U13',
  summary: 'Un beau match',
  publishedAt: new Date('2026-12-01T10:00:00Z'),
  categories: [{ id: 'c1', slug: 'communiques', label: 'Communiqués' }],
  tags: [{ id: 't1', slug: 'u13', label: 'U13' }],
  ...overrides,
});

const channel = {
  origin: 'https://club.example',
  title: 'HoopersClub',
  description: 'Les articles',
};

describe('escapeXml', () => {
  it('escapes the five characters and drops what XML forbids', () => {
    expect(escapeXml(`A & B <c> "d" 'e'`)).toBe('A &amp; B &lt;c&gt; &quot;d&quot; &apos;e&apos;');
    expect(escapeXml('a\u0000b\u0008c\ttab')).toBe('abc\ttab');
  });

  it('keeps a CDATA end marker from closing anything', () => {
    expect(escapeXml('x]]>y')).toBe('x]]&gt;y');
  });
});

describe('rfc822 and originOf', () => {
  it('formats a date for RSS and takes the origin of the request', () => {
    expect(rfc822(new Date('2026-12-01T10:00:00Z'))).toBe('Tue, 01 Dec 2026 10:00:00 GMT');
    expect(originOf(new Request('https://club.example:8443/rss.xml?x=1'))).toBe(
      'https://club.example:8443',
    );
  });
});

describe('buildRss', () => {
  it('lists each post with an absolute link, a date, a guid, categories, tags and the summary', () => {
    const xml = buildRss(channel, [post()]);

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('<title>HoopersClub</title>');
    expect(xml).toContain('<link>https://club.example/blog/victoire-u13</link>');
    expect(xml).toContain('<guid isPermaLink="true">https://club.example/blog/victoire-u13</guid>');
    expect(xml).toContain('<pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>');
    expect(xml).toContain('<category>Communiqués</category>');
    expect(xml).toContain('<category>U13</category>');
    expect(xml).toContain('<description>Un beau match</description>');
    expect(xml).toContain('href="https://club.example/rss.xml"');
  });

  it('escapes titles and summaries, and leaves out an empty summary', () => {
    const xml = buildRss(channel, [
      post({ title: 'Nous & <eux> ]]>', summary: null, categories: [], tags: [] }),
    ]);

    expect(xml).toContain('<title>Nous &amp; &lt;eux&gt; ]]&gt;</title>');
    expect(xml).not.toContain(
      '<item>\n      <title>Nous &amp; &lt;eux&gt; ]]&gt;</title>\n      <link>https://club.example/blog/victoire-u13</link>\n      <guid isPermaLink="true">https://club.example/blog/victoire-u13</guid>\n      <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>\n      <description',
    );
    expect(xml).not.toContain('<category>');
  });

  it('is valid with no post, and has no build date', () => {
    const xml = buildRss(channel, []);
    expect(xml).not.toContain('<item>');
    expect(xml).not.toContain('lastBuildDate');
    expect(xml.trim().endsWith('</rss>')).toBe(true);
  });
});

describe('buildSitemap', () => {
  it('lists the home page, the pages, the blog and the posts, with the date of the change', () => {
    const xml = buildSitemap('https://club.example', {
      pages: [{ path: 'club/equipes', updatedAt: new Date('2026-11-01T00:00:00Z') }],
      posts: [{ slug: 'victoire-u13', updatedAt: new Date('2026-12-02T08:00:00Z') }],
    });

    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect([...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1])).toEqual([
      'https://club.example/',
      'https://club.example/club/equipes',
      'https://club.example/blog',
      'https://club.example/blog/victoire-u13',
    ]);
    expect(xml).toContain('<lastmod>2026-12-02T08:00:00.000Z</lastmod>');
  });

  it('still lists the home page and the blog when there is nothing else', () => {
    const xml = buildSitemap('https://club.example', { pages: [], posts: [] });
    expect(xml.match(/<url>/g)).toHaveLength(2);
  });
});
