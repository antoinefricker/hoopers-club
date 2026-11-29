// @vitest-environment node
import { render } from 'react-email';
import { describe, expect, it } from 'vitest';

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
  const url = 'http://localhost:5173/auth/reset-password?token=abc123';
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
