import { imagePath } from '@hoopers-club/core/media/urls';
import { SiteError } from '@hoopers-club/core/site/errors';
import { updateSiteSettings } from '@hoopers-club/core/site/mutations.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { canManageSiteSettings } from '@hoopers-club/core/site/rules';
import { data } from 'react-router';

import { siteActionError } from '~/features/site/site-errors';
import { SiteHeaderScreen } from '~/features/site/site-header-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.entete';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'En-tête du site – Administration – HoopersClub' }];
}

/** Only a global admin changes the header. A scoped admin is refused like any other rank. */
async function requireSiteAdmin(request: Request) {
  const access = await requireRole(request, 'admin');
  if (!canManageSiteSettings(access.actor)) {
    throw new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
  }
  return access;
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireSiteAdmin(request);
  const settings = await getSiteSettings(database.db);
  const picked = (image: { id: string; altText: string } | null) =>
    image ? { id: image.id, altText: image.altText, src: imagePath(image.id, '320') } : null;

  return {
    values: {
      title: settings.title,
      headerColor: settings.headerColor,
      headerTextColor: settings.headerTextColorChoice,
      headerImage: picked(settings.headerImage),
      headerLogo: picked(settings.headerLogo),
    },
  };
}

/** The text of a field, or an empty string. */
const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireSiteAdmin(request);
  const form = await request.formData();

  try {
    // An empty image field means no image. The mutation reads the rest again.
    await updateSiteSettings(database.db, actor.userId, {
      title: text(form, 'title'),
      headerColor: text(form, 'headerColor'),
      // An empty field is the automatic colour.
      headerTextColor: text(form, 'headerTextColor').trim() || null,
      headerImageId: text(form, 'headerImageId') || null,
      headerLogoId: text(form, 'headerLogoId') || null,
    });
    return { ok: true, message: 'L’en-tête du site a été enregistré.' };
  } catch (error) {
    if (!(error instanceof SiteError)) throw error;
    const { status, message } = siteActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function SiteHeaderRoute({ loaderData, actionData }: Route.ComponentProps) {
  return <SiteHeaderScreen values={loaderData.values} result={actionData} />;
}
