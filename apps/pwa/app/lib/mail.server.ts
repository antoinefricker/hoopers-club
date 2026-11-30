import nodemailer from 'nodemailer';
import type { ReactElement } from 'react';
import { render } from 'react-email';

import { env } from './env.server';

const SENDER_NAME = 'HoopersClub';

/** The part of a Nodemailer transport that we use, so tests can pass a stub. */
export type MailTransport = {
  sendMail: (message: {
    from: { name: string; address: string };
    to: string;
    subject: string;
    html: string;
    text: string;
  }) => Promise<unknown>;
};

export type MailMessage = {
  to: string;
  subject: string;
  react: ReactElement;
};

/**
 * Creates a mailer that renders a React Email template to HTML and to a plain-text
 * alternative, then sends both through the transport.
 */
export function createMailer({ transport, from }: { transport: MailTransport; from: string }) {
  return {
    async sendMail({ to, subject, react }: MailMessage) {
      const [html, text] = await Promise.all([render(react), render(react, { plainText: true })]);
      await transport.sendMail({
        from: { name: SENDER_NAME, address: from },
        to,
        subject,
        html,
        text,
      });
    },
  };
}

let mailer: ReturnType<typeof createMailer> | undefined;

/** Sends an email through the SMTP server from the environment (Mailpit locally). */
export function sendMail(message: MailMessage) {
  mailer ??= createMailer({
    from: env.MAIL_FROM,
    transport: nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      ...(env.SMTP_USER && env.SMTP_PASSWORD
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
        : {}),
    }),
  });
  return mailer.sendMail(message);
}
