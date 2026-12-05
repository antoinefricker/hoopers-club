import { listScopes } from '@hoopers-club/core/access/queries.server';
import { atLeast, highestRole } from '@hoopers-club/core/access/rules';

import { assignmentLabel } from '~/features/access/roles';
import { AccountPage } from '~/features/account/account-page';
import { AdminLayout } from '~/features/admin/admin-layout';
import { adminNavigation, adminPermissions } from '~/features/admin/navigation';
import { database } from '~/lib/db.server';
import { requireAccess } from '~/lib/session.server';

import type { Route } from './+types/compte';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Mon compte – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { user, actor } = await requireAccess(request);
  const scopes = await listScopes(database.db);
  const scopeName = new Map(scopes.map((scope) => [scope.id, scope.name]));

  return {
    user: { name: user.name, email: user.email },
    roles: actor.assignments.map((assignment) =>
      assignmentLabel(
        assignment,
        assignment.scopeId ? (scopeName.get(assignment.scopeId) ?? null) : null,
      ),
    ),
    // Editors and above get the frame of the administration, like on the admin routes.
    admin: atLeast(highestRole(actor.assignments), 'editor') ? adminPermissions(actor) : null,
    emailConfirmed: new URL(request.url).searchParams.get('email') === 'confirm',
  };
}

export default function Account({ loaderData }: Route.ComponentProps) {
  const { admin, ...page } = loaderData;
  if (admin === null) return <AccountPage {...page} />;

  return (
    <AdminLayout user={page.user} items={adminNavigation(admin)}>
      <AccountPage {...page} embedded />
    </AdminLayout>
  );
}
