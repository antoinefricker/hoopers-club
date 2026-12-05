import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from '../app/root';

/** Thrown `Response`s reach the boundary as error responses with these fields. */
const errorResponse = (status: number, statusText: string) => ({
  status,
  statusText,
  data: null,
  internal: false,
});

function renderBoundary(error: unknown) {
  return render(
    <MemoryRouter>
      <ErrorBoundary {...({ error } as Parameters<typeof ErrorBoundary>[0])} />
    </MemoryRouter>,
  );
}

describe('root error boundary', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows a French access denied page for a 403, with a way back', () => {
    renderBoundary(errorResponse(403, 'Forbidden'));

    expect(screen.getByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument();
    expect(
      screen.getByText("Vous n'avez pas les droits nécessaires pour accéder à cette page."),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/');
  });

  it('tells the visitor in French that there were too many requests', () => {
    renderBoundary(errorResponse(429, 'Too Many Requests'));

    expect(screen.getByRole('heading', { name: 'Trop de tentatives' })).toBeInTheDocument();
    expect(screen.getByText('Réessayez dans quelques instants.')).toBeInTheDocument();
  });

  it('still shows the 404 page without the way back link', () => {
    renderBoundary(errorResponse(404, 'Not Found'));

    expect(screen.getByRole('heading', { name: '404' })).toBeInTheDocument();
    expect(screen.getByText("La page demandée n'a pas été trouvée.")).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps the generic message for other errors, without details in production', () => {
    vi.stubEnv('DEV', false);
    renderBoundary(new Error('boom'));

    expect(screen.getByRole('heading', { name: 'Oups !' })).toBeInTheDocument();
    expect(screen.getByText("Une erreur inattendue s'est produite.")).toBeInTheDocument();
  });
});
