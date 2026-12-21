import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { redirect } from 'react-router';

import { AccountPage } from '~/features/account/account-page';
import { accountAction, accountPageData } from '~/lib/account.server';
import { requireAccess } from '~/lib/session.server';

import type { Route } from './+types/compte';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Mon compte – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const access = await requireAccess(request);

  // Whoever can enter the administration has their account page there (`/admin/compte`). The
  // query string goes along: the link of an email change comes back here with `?email=confirm`.
  if (atLeast(highestRole(access.actor.assignments), 'editor')) {
    throw redirect(`/admin/compte${new URL(request.url).search}`);
  }
  return accountPageData(access, request);
}

export async function action({ request }: Route.ActionArgs) {
  return accountAction(await requireAccess(request), request);
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  return <AccountPage {...loaderData} result={actionData} />;
}
