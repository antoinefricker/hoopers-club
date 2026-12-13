import type { RssPost, SitemapEntries } from '@hoopers-club/core/posts/types';

/** What XML 1.0 forbids: control characters other than tab, line feed and carriage return. */
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/** Escapes a text for an element or an attribute, so that no title can break the document. */
export function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>';

/** The origin of a request, without a trailing slash: absolute links are built on it. */
export function originOf(request: Request): string {
  return new URL(request.url).origin;
}

/** An RFC 822 date, as RSS wants it: `Tue, 01 Dec 2026 10:00:00 GMT`. */
export function rfc822(date: Date): string {
  return date.toUTCString();
}

/** The absolute address of a post. */
export const postUrl = (origin: string, slug: string) => `${origin}/blog/${slug}`;

type RssChannel = { origin: string; title: string; description: string };

/** An RSS 2.0 document: the channel and one item per post, newest first as given. */
export function buildRss(channel: RssChannel, posts: RssPost[]): string {
  const blog = `${channel.origin}/blog`;
  const items = posts.map((post) => {
    const link = escapeXml(postUrl(channel.origin, post.slug));
    const categories = [...post.categories, ...post.tags]
      .map((entry) => `      <category>${escapeXml(entry.label)}</category>`)
      .join('\n');
    return [
      '    <item>',
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${link}</link>`,
      `      <guid isPermaLink="true">${link}</guid>`,
      `      <pubDate>${rfc822(post.publishedAt)}</pubDate>`,
      post.summary ? `      <description>${escapeXml(post.summary)}</description>` : null,
      categories || null,
      '    </item>',
    ]
      .filter((line) => line !== null)
      .join('\n');
  });

  return [
    XML_HEADER,
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(channel.title)}</title>`,
    `    <link>${escapeXml(blog)}</link>`,
    `    <description>${escapeXml(channel.description)}</description>`,
    '    <language>fr-FR</language>',
    `    <atom:link href="${escapeXml(`${channel.origin}/rss.xml`)}" rel="self" type="application/rss+xml"/>`,
    ...(posts[0] ? [`    <lastBuildDate>${rfc822(posts[0].publishedAt)}</lastBuildDate>`] : []),
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

/** A sitemap: the home page, the public pages, the blog and the public posts. */
export function buildSitemap(origin: string, entries: SitemapEntries): string {
  const url = (path: string, lastmod?: Date) =>
    [
      '  <url>',
      `    <loc>${escapeXml(`${origin}${path}`)}</loc>`,
      lastmod ? `    <lastmod>${lastmod.toISOString()}</lastmod>` : null,
      '  </url>',
    ]
      .filter((line) => line !== null)
      .join('\n');

  return [
    XML_HEADER,
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url('/'),
    ...entries.pages.map((page) => url(`/${page.path}`, page.updatedAt)),
    url('/blog'),
    ...entries.posts.map((post) => url(`/blog/${post.slug}`, post.updatedAt)),
    '</urlset>',
    '',
  ].join('\n');
}
