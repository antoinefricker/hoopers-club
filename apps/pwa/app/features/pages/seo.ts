import type { SeoData } from '@hoopers-club/core/pages/types';

/** The id of the public layout route, whose loader reads the settings of the site. */
export const PUBLIC_LAYOUT_ROUTE_ID = 'routes/_public';

/**
 * The title that tags use when the layout did not load, which is the case of the error pages. It is
 * the title that a fresh install starts with.
 */
export const FALLBACK_SITE_TITLE = 'HoopersClub';

/** The title of the site, read from the data of the public layout among the matches of a route. */
export function siteTitleOf(
  matches: readonly ({ id: string; loaderData?: unknown } | undefined)[] | undefined,
): string {
  const layout = matches?.find((match) => match?.id === PUBLIC_LAYOUT_ROUTE_ID);
  const site = (layout?.loaderData as { site?: { title?: unknown } } | undefined)?.site;
  return typeof site?.title === 'string' && site.title !== '' ? site.title : FALLBACK_SITE_TITLE;
}

type MetaDescriptor =
  { title: string } | { name: string; content: string } | { property: string; content: string };

/**
 * The tags of a page: the title (the SEO title, else the title, then the site title), the
 * description, the Open Graph and Twitter tags when there is something to share, and `noindex` for
 * a page that is not public to everyone.
 */
export function pageMeta(
  page: { seo: SeoData; restricted: boolean },
  siteTitle: string,
): MetaDescriptor[] {
  const { seo } = page;
  const title = `${seo.title} – ${siteTitle}`;
  const tags: MetaDescriptor[] = [{ title }];

  if (seo.description) tags.push({ name: 'description', content: seo.description });
  tags.push({ property: 'og:title', content: seo.title });
  tags.push({ property: 'og:site_name', content: siteTitle });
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
