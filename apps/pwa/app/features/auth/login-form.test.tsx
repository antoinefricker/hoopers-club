import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { authClient } from '~/lib/auth.client';

import { LoginForm } from './login-form';

vi.mock('~/lib/auth.client', () => ({
  authClient: {
    signIn: { email: vi.fn(), emailOtp: vi.fn(), social: vi.fn() },
    emailOtp: { sendVerificationOtp: vi.fn() },
  },
}));

const signInEmail = authClient.signIn.email as unknown as Mock;
const signInEmailOtp = authClient.signIn.emailOtp as unknown as Mock;
const signInSocial = authClient.signIn.social as unknown as Mock;
const sendVerificationOtp = authClient.emailOtp.sendVerificationOtp as unknown as Mock;

const ok = { data: {}, error: null };

function renderLogin(options: { googleEnabled?: boolean; redirectTo?: string | null } = {}) {
  const { googleEnabled = false, redirectTo } = options;
  const Stub = createRoutesStub([
    {
      path: '/auth/connexion',
      Component: () => <LoginForm googleEnabled={googleEnabled} redirectTo={redirectTo} />,
    },
    { path: '/compte', Component: () => <p>Page compte</p> },
    { path: '/admin/pages', Component: () => <p>Page admin</p> },
    { path: '/auth/reinitialiser-mot-de-passe', Component: () => <p>Page mot de passe oublié</p> },
  ]);
  return render(<Stub initialEntries={['/auth/connexion']} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('sign in with a password', () => {
  it('sends the credentials and goes to the account page', async () => {
    signInEmail.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.type(
      screen.getByLabelText('Mot de passe', { selector: 'input' }),
      'a-long-enough-password',
    );
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(signInEmail).toHaveBeenCalledWith({
      email: 'admin@hoopers-club.local',
      password: 'a-long-enough-password',
    });
    expect(await screen.findByText('Page compte')).toBeInTheDocument();
  });

  it('returns to the requested page', async () => {
    signInEmail.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderLogin({ redirectTo: '/admin/pages' });

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.type(
      screen.getByLabelText('Mot de passe', { selector: 'input' }),
      'a-long-enough-password',
    );
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByText('Page admin')).toBeInTheDocument();
  });

  it('ignores a redirect to another site', async () => {
    signInEmail.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderLogin({ redirectTo: '//evil.example' });

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.type(
      screen.getByLabelText('Mot de passe', { selector: 'input' }),
      'a-long-enough-password',
    );
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByText('Page compte')).toBeInTheDocument();
  });

  it('shows a French error and stays on the page when the sign in fails', async () => {
    signInEmail.mockResolvedValue({
      data: null,
      error: { code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 },
    });
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.type(
      screen.getByLabelText('Mot de passe', { selector: 'input' }),
      'wrong-password-here',
    );
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Adresse email ou mot de passe incorrect.',
    );
    expect(screen.queryByText('Page compte')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
  });

  it('links to the password reset', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('link', { name: 'Mot de passe oublié ?' }));

    expect(await screen.findByText('Page mot de passe oublié')).toBeInTheDocument();
  });
});

describe('sign in with a one-time password', () => {
  async function openCodeTab(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'Code par email' }));
  }

  it('asks for a code, then signs in with it', async () => {
    sendVerificationOtp.mockResolvedValue(ok);
    signInEmailOtp.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderLogin();
    await openCodeTab(user);

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));

    expect(sendVerificationOtp).toHaveBeenCalledWith({
      email: 'admin@hoopers-club.local',
      type: 'sign-in',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Si l’adresse admin@hoopers-club.local correspond à un compte',
    );

    await user.type(screen.getByLabelText('Code reçu par email'), '482913');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(signInEmailOtp).toHaveBeenCalledWith({
      email: 'admin@hoopers-club.local',
      otp: '482913',
    });
    expect(await screen.findByText('Page compte')).toBeInTheDocument();
  });

  it('shows a French error for a wrong code', async () => {
    sendVerificationOtp.mockResolvedValue(ok);
    signInEmailOtp.mockResolvedValue({ data: null, error: { code: 'INVALID_OTP', status: 400 } });
    const user = userEvent.setup();
    renderLogin();
    await openCodeTab(user);

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par email'), '000000');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce code est incorrect.');
  });

  it('explains rate limiting when asking for a code', async () => {
    sendVerificationOtp.mockResolvedValue({ data: null, error: { status: 429 } });
    const user = userEvent.setup();
    renderLogin();
    await openCodeTab(user);

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de tentatives.');
    expect(screen.queryByLabelText('Code reçu par email')).not.toBeInTheDocument();
  });

  it('lets the user start over with another address', async () => {
    sendVerificationOtp.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderLogin();
    await openCodeTab(user);

    await user.type(screen.getByLabelText('Adresse email'), 'admin@hoopers-club.local');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.click(
      await screen.findByRole('button', {
        name: 'Utiliser une autre adresse ou demander un nouveau code',
      }),
    );

    expect(screen.getByRole('button', { name: 'Recevoir un code' })).toBeInTheDocument();
  });
});

describe('sign in with Google', () => {
  it('is hidden when Google is not configured', () => {
    renderLogin({ googleEnabled: false });

    expect(screen.queryByRole('button', { name: 'Continuer avec Google' })).not.toBeInTheDocument();
  });

  it('starts the Google sign in and comes back to the requested page', async () => {
    signInSocial.mockResolvedValue({ data: {}, error: null });
    const user = userEvent.setup();
    renderLogin({ googleEnabled: true, redirectTo: '/admin/pages' });

    await user.click(screen.getByRole('button', { name: 'Continuer avec Google' }));

    expect(signInSocial).toHaveBeenCalledWith({ provider: 'google', callbackURL: '/admin/pages' });
  });
});

describe('accessibility', () => {
  it('labels every field and can be reached with the keyboard', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.tab();
    expect(screen.getByRole('tab', { name: 'Mot de passe' })).toHaveFocus();
    expect(screen.getByLabelText('Adresse email')).toBeRequired();
    expect(screen.getByLabelText('Mot de passe', { selector: 'input' })).toBeRequired();
  });
});
