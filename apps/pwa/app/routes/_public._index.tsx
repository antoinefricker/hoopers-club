import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';
import { getAccess } from '~/lib/session.server';

import type { Route } from './+types/_public._index';

export function meta(_args: Route.MetaArgs) {
  return [
    { title: 'HoopersClub' },
    { name: 'description', content: 'Le site internet de votre club de basket.' },
  ];
}

// Editors and above (on any scope) can enter the administration, like in the admin route.
export async function loader({ request }: Route.LoaderArgs) {
  const access = await getAccess(request);
  return {
    canAccessAdmin: access !== null && atLeast(highestRole(access.actor.assignments), 'editor'),
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <main className="container mx-auto p-4 pt-16">
      <h1 className="text-3xl font-bold">HoopersClub</h1>
      <p className="mt-2">Le site internet de votre club de basket.</p>
      <Button asChild className="mt-6">
        {loaderData.canAccessAdmin ? (
          <Link to="/admin">Administration</Link>
        ) : (
          <Link to="/auth/connexion">Se connecter</Link>
        )}
      </Button>
    </main>
  );
}
