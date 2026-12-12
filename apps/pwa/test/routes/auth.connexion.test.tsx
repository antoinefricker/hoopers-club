import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createRoutesStub, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import Login from '../../app/routes/auth.connexion';
import { findToast, getToasts } from '../toast';

vi.mock('~/lib/session.server', () => ({ getUser: vi.fn() }));

function renderLogin(passwordChanged: boolean, url: string) {
  function Where() {
    return <p data-testid="where">{useLocation().search}</p>;
  }
  const Stub = createRoutesStub([
    {
      path: '/auth/connexion',
      loader: () => ({ passwordChanged, googleEnabled: false, redirectTo: '/compte' }),
      Component: () => (
        <>
          <Login
            {...({
              loaderData: { passwordChanged, googleEnabled: false },
            } as unknown as ComponentProps<typeof Login>)}
          />
          <Where />
        </>
      ),
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
}

describe('login page', () => {
  it('confirms in a toast that the password was changed, then clears the address', async () => {
    renderLogin(true, '/auth/connexion?reset=ok');

    const toast = await findToast();
    expect(toast).toHaveTextContent('Votre mot de passe a été modifié.');
    expect(toast).toHaveAttribute('data-type', 'success');
    expect(await screen.findByTestId('where')).toHaveTextContent(/^$/);
  });

  it('shows no toast otherwise', async () => {
    renderLogin(false, '/auth/connexion');

    await screen.findByTestId('where');
    expect(getToasts()).toHaveLength(0);
  });
});
