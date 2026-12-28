import { Outlet } from 'react-router';

import { parseSidebarCookie } from '~/components/ui/sidebar-state';
import { AdminLayout } from '~/features/admin/admin-layout';
import { adminNavigation, adminPermissions } from '~/features/admin/navigation';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Administration – HoopersClub' }];
}

// The administration is for editors and above. Each child route checks its own rank too:
// a child loader can be called without going through this one.
export async function loader({ request }: Route.LoaderArgs) {
  const { user, actor } = await requireRole(request, 'editor');
  return {
    user: { name: user.name },
    permissions: adminPermissions(actor),
    sidebarOpen: parseSidebarCookie(request.headers.get('Cookie')),
  };
}

export default function Admin({ loaderData }: Route.ComponentProps) {
  return (
    <AdminLayout
      user={loaderData.user}
      items={adminNavigation(loaderData.permissions)}
      defaultOpen={loaderData.sidebarOpen}
    >
      <Outlet />
    </AdminLayout>
  );
}
