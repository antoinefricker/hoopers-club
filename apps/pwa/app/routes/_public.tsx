import { imagePath } from '@hoopers-club/core/media/urls';
import { getMenuForViewer } from '@hoopers-club/core/menus/queries.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { Outlet } from 'react-router';

import { SiteMenu } from '~/features/menus/site-menu';
import { SiteFooter } from '~/features/site/site-footer';
import { SiteHeader } from '~/features/site/site-header';
import { database } from '~/lib/db.server';
import { getAccess } from '~/lib/session.server';

import type { Route } from './+types/_public';

// The layout of the public site: the header with the main menu, the page, the footer. The pages
// keep their own loaders and headers; this loader reads the settings, which every visitor sees,
// and the two menus, filtered for the person who looks. The title it returns is also what the
// pages put in their tab title (`siteTitleOf`).
export async function loader({ request }: Route.LoaderArgs) {
  const viewer = (await getAccess(request))?.actor ?? null;
  const now = new Date();
  const [settings, mainMenu, footerMenu] = await Promise.all([
    getSiteSettings(database.db),
    getMenuForViewer(database.db, viewer, 'main', now),
    getMenuForViewer(database.db, viewer, 'footer', now),
  ]);
  return {
    site: {
      title: settings.title,
      color: settings.headerColor,
      textColor: settings.headerTextColor,
      // The images of the header are public: the banner is wide, the logo small.
      bannerSrc: settings.headerImage ? imagePath(settings.headerImage.id, '1600') : null,
      logoSrc: settings.headerLogo ? imagePath(settings.headerLogo.id, '320') : null,
    },
    mainMenu,
    footerMenu,
  };
}

// The feed of the blog, for the readers of feeds and the browsers that look for one.
export const links: Route.LinksFunction = () => [
  { rel: 'alternate', type: 'application/rss+xml', title: 'Blog', href: '/rss.xml' },
];

export default function PublicLayout({ loaderData }: Route.ComponentProps) {
  const { site, mainMenu, footerMenu } = loaderData;
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader
        title={site.title}
        color={site.color}
        textColor={site.textColor}
        bannerSrc={site.bannerSrc}
        logoSrc={site.logoSrc}
        href="/"
      >
        <SiteMenu items={mainMenu} color={site.color} textColor={site.textColor} />
      </SiteHeader>
      <div className="flex-1">
        <Outlet />
      </div>
      <SiteFooter items={footerMenu} color={site.color} textColor={site.textColor} />
    </div>
  );
}
