// @vitest-environment node
import { render } from 'react-email';
import { describe, expect, it } from 'vitest';

import { ApproveEmailChangeEmail, VerifyNewEmailEmail } from './change-email-emails';
import { InvitationEmail } from './invitation-email';
import { OtpEmail } from './otp-email';
import { ResetPasswordEmail } from './reset-password-email';

describe('OtpEmail', () => {
  it('shows the code and its validity, in French', async () => {
    const element = <OtpEmail code="482913" expiresInMinutes={5} />;

    const html = await render(element);
    const text = await render(element, { plainText: true });

    expect(html).toContain('lang="fr"');
    expect(html).toContain('482913');
    expect(text).toContain('482913');
    expect(text).toContain('Ce code est valable 5 minutes');
  });
});

describe('ResetPasswordEmail', () => {
  const url = 'http://localhost:5173/auth/reinitialiser-mot-de-passe?token=abc123';
  const element = <ResetPasswordEmail url={url} expiresInMinutes={60} />;

  it('links the button to the reset page', async () => {
    const html = await render(element);

    expect(html).toContain('lang="fr"');
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain('Choisir un nouveau mot de passe');
  });

  it('keeps the link readable in the plain-text version', async () => {
    const text = await render(element, { plainText: true });

    expect(text).toContain(url);
    expect(text).toContain('Ce lien est valable 60 minutes');
  });
});

describe('InvitationEmail', () => {
  const url = 'http://localhost:5173/auth/invitation/abc123';

  it('names the sender and links the button to the invitation', async () => {
    const element = (
      <InvitationEmail inviterName="Camille Martin" roleLabels={[]} url={url} expiresInDays={7} />
    );

    const html = await render(element);
    const text = await render(element, { plainText: true });

    expect(html).toContain('lang="fr"');
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain('Créer mon compte');
    expect(text).toContain('Camille Martin vous invite à créer un compte sur HoopersClub');
    expect(text).toContain('Ce lien est valable 7 jours');
    expect(text).toContain(url);
  });

  it('mentions the roles only when the invitation gives some', async () => {
    const withRole = await render(
      <InvitationEmail
        inviterName="C"
        roleLabels={['Éditeur · Partenaires']}
        url={url}
        expiresInDays={7}
      />,
      { plainText: true },
    );
    const withRoles = await render(
      <InvitationEmail
        inviterName="C"
        roleLabels={['Éditeur · Partenaires', 'Membre · global']}
        url={url}
        expiresInDays={7}
      />,
      { plainText: true },
    );
    const without = await render(
      <InvitationEmail inviterName="C" roleLabels={[]} url={url} expiresInDays={7} />,
      { plainText: true },
    );

    expect(withRole).toContain('Rôle prévu : Éditeur · Partenaires.');
    expect(withRoles).toContain('Rôles prévus : Éditeur · Partenaires, Membre · global.');
    expect(without).not.toContain('Rôle prévu');
    expect(without).not.toContain('Rôles prévus');
  });
});

describe('change of email address', () => {
  const url = 'http://localhost:5173/api/auth/verify-email?token=abc';

  it('asks the current address to approve, naming the new one', async () => {
    const element = (
      <ApproveEmailChangeEmail newEmail="new@club.example" url={url} expiresInMinutes={60} />
    );

    const html = await render(element);
    const text = await render(element, { plainText: true });

    expect(html).toContain('lang="fr"');
    expect(html).toContain(`href="${url}"`);
    expect(text).toContain('new@club.example');
    expect(text).toContain('Approuver le changement');
    expect(text).toContain('Ce lien est valable 60 minutes');
    expect(text).toContain('ne faites rien : votre adresse ne changera pas');
  });

  it('asks the new address to confirm', async () => {
    const element = <VerifyNewEmailEmail url={url} expiresInMinutes={60} />;

    const html = await render(element);
    const text = await render(element, { plainText: true });

    expect(html).toContain(`href="${url}"`);
    expect(text).toContain('Confirmer mon adresse');
    expect(text).toContain('Ce lien est valable 60 minutes');
  });
});
