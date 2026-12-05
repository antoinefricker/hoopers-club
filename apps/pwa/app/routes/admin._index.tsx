import { Link } from 'react-router';

import { Card, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { adminNavigation, adminPermissions } from '~/features/admin/navigation';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Tableau de bord – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  return { permissions: adminPermissions(actor) };
}

// Every editor sees this card first, alone on its row, whatever the sections they manage.
// It is not in the navigation.
const siteCard = {
  key: 'site',
  label: 'Accéder au site',
  to: '/',
  description: 'Voir le site tel que le voient les visiteurs.',
};

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const sections = adminNavigation(loaderData.permissions).filter(
    (item) => item.key !== 'dashboard',
  );
  const cards = [siteCard, ...sections];

  return (
    <div className="grid max-w-3xl gap-6">
      <h1 className="text-3xl font-bold">Tableau de bord</h1>
      {sections.length === 0 && (
        <p>
          Votre rôle vous permet de modifier des contenus. Les outils de gestion des contenus
          arrivent bientôt.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {cards.map((item) => (
          <li key={item.key} className={item.key === 'site' ? 'sm:col-span-2' : undefined}>
            <Link
              to={item.to}
              className="block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            >
              <Card className="h-full transition-colors hover:bg-muted">
                <CardHeader>
                  <CardTitle role="heading" aria-level={2}>
                    {item.label}
                  </CardTitle>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
