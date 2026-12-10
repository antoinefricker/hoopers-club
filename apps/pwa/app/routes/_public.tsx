import { imagePath } from '@hoopers-club/core/media/urls';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { Outlet } from 'react-router';

import { SiteHeader } from '~/features/site/site-header';
import { database } from '~/lib/db.server';

import type { Route } from './+types/_public';

// The layout of the public site: the header, then the page. The pages keep their own loaders and
// headers; this loader only reads the settings, which every visitor sees. The title it returns is
// also what the pages put in their tab title (`siteTitleOf`).
export async function loader(_args: Route.LoaderArgs) {
  const settings = await getSiteSettings(database.db);
  return {
    site: {
      title: settings.title,
      color: settings.headerColor,
      textColor: settings.headerTextColor,
      // The images of the header are public: the banner is wide, the logo small.
      bannerSrc: settings.headerImage ? imagePath(settings.headerImage.id, '1600') : null,
      logoSrc: settings.headerLogo ? imagePath(settings.headerLogo.id, '320') : null,
    },
  };
}

export default function PublicLayout({ loaderData }: Route.ComponentProps) {
  const { site } = loaderData;
  return (
    <>
      <SiteHeader
        title={site.title}
        color={site.color}
        textColor={site.textColor}
        bannerSrc={site.bannerSrc}
        logoSrc={site.logoSrc}
        href="/"
      />
      <Outlet />
    </>
  );
}
