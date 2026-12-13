import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { AcceptInvitation, InvalidInvitation } from './accept-invitation';

const invitation = {
  email: 'coach@club.example',
  inviterName: 'Camille Martin',
  roleLabels: ['Éditeur · Partenaires'],
};

function renderAccept(props: Partial<Parameters<typeof AcceptInvitation>[0]> = {}) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/auth/invitation/:token',
      Component: () => <AcceptInvitation invitation={invitation} {...props} />,
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
        return null;
      },
    },
  ]);
  render(<Stub initialEntries={['/auth/invitation/abc']} />);
  return submissions;
}

describe('AcceptInvitation', () => {
  it('names the sender, shows the address and the role, in French', () => {
    renderAccept();

    expect(screen.getByRole('heading', { name: 'Créer votre compte' })).toBeInTheDocument();
    expect(
      screen.getByText('Camille Martin vous invite à rejoindre HoopersClub.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse email')).toHaveValue('coach@club.example');
    expect(screen.getByLabelText('Adresse email')).toHaveAttribute('readonly');
    expect(screen.getByText('Rôle prévu : Éditeur · Partenaires.')).toBeInTheDocument();
  });

  it('lists every role when the invitation gives several', () => {
    renderAccept({
      invitation: { ...invitation, roleLabels: ['Éditeur · Partenaires', 'Membre · global'] },
    });

    expect(
      screen.getByText('Rôles prévus : Éditeur · Partenaires, Membre · global.'),
    ).toBeInTheDocument();
  });

  it('copes with an unknown sender and a plain account', () => {
    renderAccept({ invitation: { email: 'a@b.example', inviterName: null, roleLabels: [] } });

    expect(
      screen.getByText('Un responsable du club vous invite à rejoindre HoopersClub.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Rôle prévu/)).not.toBeInTheDocument();
  });

  it('shows an error above the form', () => {
    renderAccept({ message: 'Les deux mots de passe ne sont pas identiques.' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Les deux mots de passe ne sont pas identiques.',
    );
  });

  it('labels the fields and asks for a password of at least 12 characters', () => {
    renderAccept();

    expect(screen.getByLabelText('Votre nom')).toBeRequired();
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('minlength', '12');
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirmer le mot de passe')).toBeRequired();
  });

  it('sends the name, the password and its confirmation', async () => {
    const person = userEvent.setup();
    const submissions = renderAccept();

    await person.type(screen.getByLabelText('Votre nom'), 'Alex Coach');
    await person.type(screen.getByLabelText('Mot de passe'), 'a-password-of-12-chars');
    await person.type(screen.getByLabelText('Confirmer le mot de passe'), 'a-password-of-12-chars');
    await person.click(screen.getByRole('button', { name: 'Créer mon compte' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        {
          name: 'Alex Coach',
          password: 'a-password-of-12-chars',
          confirmation: 'a-password-of-12-chars',
        },
      ]),
    );
  });
});

describe('InvalidInvitation', () => {
  it('explains, without saying why the link failed, and points to the login page', () => {
    const Stub = createRoutesStub([{ path: '/', Component: InvalidInvitation }]);
    render(<Stub />);

    expect(screen.getByRole('heading', { name: 'Lien d’invitation invalide' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('expiré ou déjà servi');
    expect(screen.getByRole('link', { name: 'Aller à la connexion' })).toHaveAttribute(
      'href',
      '/auth/connexion',
    );
  });
});
