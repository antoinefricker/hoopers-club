import './app.css';

import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from 'react-router';

import { Toaster } from '~/components/ui/sonner';

import type { Route } from './+types/root';

export const links: Route.LinksFunction = () => [
  { rel: 'manifest', href: '/manifest.webmanifest' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <Toaster />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = 'Oups !';
  let details = "Une erreur inattendue s'est produite.";
  let stack: string | undefined;

  let denied = false;

  if (isRouteErrorResponse(error)) {
    denied = error.status === 403;
    message = denied
      ? 'Accès refusé'
      : error.status === 404
        ? '404'
        : error.status === 429
          ? 'Trop de tentatives'
          : 'Erreur';
    details = denied
      ? "Vous n'avez pas les droits nécessaires pour accéder à cette page."
      : error.status === 404
        ? "La page demandée n'a pas été trouvée."
        : error.status === 429
          ? 'Réessayez dans quelques instants.'
          : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="container mx-auto p-4 pt-16">
      <h1>{message}</h1>
      <p>{details}</p>
      {denied && (
        <p className="mt-4">
          <Link to="/" className="underline underline-offset-4">
            Retour à l’accueil
          </Link>
        </p>
      )}
      {stack && (
        <pre className="w-full overflow-x-auto p-4">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
