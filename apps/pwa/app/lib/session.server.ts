import { redirect } from 'react-router';

import { auth } from './auth.server';

/** The signed-in user of a request, or `null` for a visitor. */
export async function getUser(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user ?? null;
}

/**
 * The signed-in user of a request. A visitor is redirected to the login page, which brings
 * them back to the requested page after they sign in.
 */
export async function requireUser(request: Request) {
  const user = await getUser(request);
  if (user) return user;

  const url = new URL(request.url);
  const redirectTo = encodeURIComponent(`${url.pathname}${url.search}`);
  throw redirect(`/auth/login?redirectTo=${redirectTo}`);
}
