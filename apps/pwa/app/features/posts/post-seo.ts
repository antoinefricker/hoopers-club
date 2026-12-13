import type { PostSeo } from '@hoopers-club/core/posts/types';

type MetaDescriptor =
  { title: string } | { name: string; content: string } | { property: string; content: string };

/**
 * The tags of a post: the title (the SEO title, else the title, then the site title), the
 * description, the Open Graph tags with `og:type` set to `article`, the Twitter card, and `noindex`
 * for a post that is not public to everyone.
 */
export function postMeta(
  post: { seo: PostSeo; restricted: boolean; publishedAt: Date | null },
  siteTitle: string,
): MetaDescriptor[] {
  const { seo } = post;
  const tags: MetaDescriptor[] = [{ title: `${seo.title} – ${siteTitle}` }];

  if (seo.description) tags.push({ name: 'description', content: seo.description });
  tags.push({ property: 'og:type', content: 'article' });
  tags.push({ property: 'og:title', content: seo.title });
  tags.push({ property: 'og:site_name', content: siteTitle });
  if (seo.description) tags.push({ property: 'og:description', content: seo.description });
  if (post.publishedAt) {
    tags.push({ property: 'article:published_time', content: post.publishedAt.toISOString() });
  }
  if (seo.imageUrl) {
    tags.push({ property: 'og:image', content: seo.imageUrl });
    tags.push({ name: 'twitter:card', content: 'summary_large_image' });
  } else {
    tags.push({ name: 'twitter:card', content: 'summary' });
  }
  if (post.restricted) tags.push({ name: 'robots', content: 'noindex' });
  return tags;
}

/** The tags of the feed, with the filter in use in its title. */
export function blogMeta(filters: string[], siteTitle: string): MetaDescriptor[] {
  const title = ['Blog', ...filters].join(' · ');
  return [
    { title: `${title} – ${siteTitle}` },
    { property: 'og:type', content: 'website' },
    { property: 'og:title', content: title },
    { property: 'og:site_name', content: siteTitle },
  ];
}
