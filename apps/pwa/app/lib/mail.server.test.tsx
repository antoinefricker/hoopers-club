// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { OtpEmail } from '~/emails/otp-email';

import { createMailer } from './mail.server';

describe('createMailer', () => {
  it('sends the rendered HTML and plain text with the right envelope', async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    const mailer = createMailer({ transport: { sendMail }, from: 'no-reply@hoopers-club.local' });

    await mailer.sendMail({
      to: 'admin@hoopers-club.local',
      subject: 'Votre code',
      react: <OtpEmail code="123456" expiresInMinutes={5} />,
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const message = sendMail.mock.calls[0]![0];
    expect(message.from).toEqual({ name: 'HoopersClub', address: 'no-reply@hoopers-club.local' });
    expect(message.to).toBe('admin@hoopers-club.local');
    expect(message.subject).toBe('Votre code');
    expect(message.html).toContain('123456');
    expect(message.text).toContain('123456');
  });

  it('lets a transport failure reach the caller', async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error('connection refused'));
    const mailer = createMailer({ transport: { sendMail }, from: 'no-reply@hoopers-club.local' });

    await expect(
      mailer.sendMail({
        to: 'admin@hoopers-club.local',
        subject: 'Votre code',
        react: <OtpEmail code="123456" expiresInMinutes={5} />,
      }),
    ).rejects.toThrow('connection refused');
  });
});
