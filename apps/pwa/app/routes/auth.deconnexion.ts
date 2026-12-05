import { redirect } from 'react-router';

import { auth } from '~/lib/auth.server';

import type { Route } from './+types/auth.deconnexion';

// Signing out changes state, so it only answers to POST: a link or an image cannot trigger it.
export function loader() {
  throw new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
}

export async function action({ request }: Route.ActionArgs) {
  const response = await auth.api.signOut({ headers: request.headers, asResponse: true });
  // Keep the headers of Better Auth's answer: they clear the session cookie.
  return redirect('/auth/connexion', { headers: response.headers });
}
