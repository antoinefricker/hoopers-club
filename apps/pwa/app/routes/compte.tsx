import { Form } from 'react-router';

import { Button } from '~/components/ui/button';
import { requireUser } from '~/lib/session.server';

import type { Route } from './+types/compte';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Mon compte – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  return { email: user.email, name: user.name };
}

export default function Account({ loaderData }: Route.ComponentProps) {
  return (
    <main className="container mx-auto max-w-2xl p-4 pt-16">
      <h1 className="text-3xl font-bold">Mon compte</h1>
      <p className="mt-4">
        Connecté en tant que <strong>{loaderData.email}</strong>.
      </p>
      <Form method="post" action="/auth/logout" className="mt-6">
        <Button type="submit" variant="outline">
          Se déconnecter
        </Button>
      </Form>
    </main>
  );
}
