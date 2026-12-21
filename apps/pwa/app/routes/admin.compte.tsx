import { AccountPage } from '~/features/account/account-page';
import { accountAction, accountPageData } from '~/lib/account.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.compte';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Mon compte – Administration – HoopersClub' }];
}

// The account page of editors and above, inside the administration. The route checks the rank
// itself: a child loader can be called without going through the layout.
export async function loader({ request }: Route.LoaderArgs) {
  return accountPageData(await requireRole(request, 'editor'), request);
}

export async function action({ request }: Route.ActionArgs) {
  return accountAction(await requireRole(request, 'editor'), request);
}

export default function AdminAccount({ loaderData, actionData }: Route.ComponentProps) {
  return <AccountPage {...loaderData} result={actionData} embedded />;
}
