import { Link } from 'react-router';

import { Button } from '~/components/ui/button';

import type { Route } from './+types/_public._index';

export function meta(_args: Route.MetaArgs) {
  return [
    { title: 'HoopersClub' },
    { name: 'description', content: 'Le site internet de votre club de basket.' },
  ];
}

export default function Home() {
  return (
    <main className="container mx-auto p-4 pt-16">
      <h1 className="text-3xl font-bold">HoopersClub</h1>
      <p className="mt-2">Le site internet de votre club de basket.</p>
      <div className="mt-6 flex gap-2">
        <Button>Découvrir</Button>
        <Button asChild variant="outline">
          <Link to="/auth/login">Se connecter</Link>
        </Button>
      </div>
    </main>
  );
}
