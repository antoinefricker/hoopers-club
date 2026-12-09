import type { SeoData } from '@hoopers-club/core/pages/types';

export const SITE_NAME = 'HoopersClub';

type MetaDescriptor =
  { title: string } | { name: string; content: string } | { property: string; content: string };

/**
 * The tags of a page: the title (the SEO title, else the title, then the site name), the
 * description, the Open Graph and Twitter tags when there is something to share, and `noindex` for
 * a page that is not public to everyone.
 */
export function pageMeta(page: { seo: SeoData; restricted: boolean }): MetaDescriptor[] {
  const { seo } = page;
  const title = `${seo.title} – ${SITE_NAME}`;
  const tags: MetaDescriptor[] = [{ title }];

  if (seo.description) tags.push({ name: 'description', content: seo.description });
  tags.push({ property: 'og:title', content: seo.title });
  tags.push({ property: 'og:site_name', content: SITE_NAME });
  if (seo.description) tags.push({ property: 'og:description', content: seo.description });
  if (seo.imageUrl) {
    tags.push({ property: 'og:image', content: seo.imageUrl });
    tags.push({ name: 'twitter:card', content: 'summary_large_image' });
  } else {
    tags.push({ name: 'twitter:card', content: 'summary' });
  }
  if (page.restricted) tags.push({ name: 'robots', content: 'noindex' });
  return tags;
}
