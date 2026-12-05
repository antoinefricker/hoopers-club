import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { authClient } from '~/lib/auth.client';

import { NewPasswordForm, RequestPasswordResetForm } from './reset-password-forms';

vi.mock('~/lib/auth.client', () => ({
  authClient: { requestPasswordReset: vi.fn(), resetPassword: vi.fn() },
}));

const requestPasswordReset = authClient.requestPasswordReset as unknown as Mock;
const resetPassword = authClient.resetPassword as unknown as Mock;

const ok = { data: {}, error: null };

function renderAt(Component: () => React.ReactElement) {
  const Stub = createRoutesStub([
    { path: '/auth/reinitialiser-mot-de-passe', Component },
    { path: '/auth/connexion', Component: () => <p>Page connexion</p> },
  ]);
  return render(<Stub initialEntries={['/auth/reinitialiser-mot-de-passe']} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RequestPasswordResetForm', () => {
  it('sends the request and gives the same answer for every address', async () => {
    requestPasswordReset.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderAt(() => <RequestPasswordResetForm />);

    await user.type(screen.getByLabelText('Adresse email'), 'nobody@example.com');
    await user.click(screen.getByRole('button', { name: 'Envoyer le lien' }));

    expect(requestPasswordReset).toHaveBeenCalledWith({
      email: 'nobody@example.com',
      redirectTo: '/auth/reinitialiser-mot-de-passe',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Si cette adresse correspond à un compte, un email vient de lui être envoyé',
    );
  });

  it('explains rate limiting', async () => {
    requestPasswordReset.mockResolvedValue({ data: null, error: { status: 429 } });
    const user = userEvent.setup();
    renderAt(() => <RequestPasswordResetForm />);

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.click(screen.getByRole('button', { name: 'Envoyer le lien' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de tentatives.');
  });
});

describe('NewPasswordForm', () => {
  async function fill(
    user: ReturnType<typeof userEvent.setup>,
    password: string,
    confirmation: string,
  ) {
    await user.type(screen.getByLabelText('Nouveau mot de passe'), password);
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), confirmation);
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
  }

  it('saves the new password with the token and goes to the login page', async () => {
    resetPassword.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderAt(() => <NewPasswordForm token="abc123" />);

    await fill(user, 'a-brand-new-password', 'a-brand-new-password');

    expect(resetPassword).toHaveBeenCalledWith({
      newPassword: 'a-brand-new-password',
      token: 'abc123',
    });
    expect(await screen.findByText('Page connexion')).toBeInTheDocument();
  });

  it('refuses two different passwords without calling the server', async () => {
    const user = userEvent.setup();
    renderAt(() => <NewPasswordForm token="abc123" />);

    await fill(user, 'a-brand-new-password', 'another-brand-new-one');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Les deux mots de passe ne sont pas identiques.',
    );
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('shows a French error when the link has expired', async () => {
    resetPassword.mockResolvedValue({ data: null, error: { code: 'INVALID_TOKEN', status: 400 } });
    const user = userEvent.setup();
    renderAt(() => <NewPasswordForm token="expired" />);

    await fill(user, 'a-brand-new-password', 'a-brand-new-password');

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien est invalide ou a expiré.');
  });
});
