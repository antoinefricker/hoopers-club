import { schema } from '@hoopers-club/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP } from 'better-auth/plugins';

import {
  ApproveEmailChangeEmail,
  approveEmailChangeSubject,
  VerifyNewEmailEmail,
  verifyNewEmailSubject,
} from '~/emails/change-email-emails';
import { OtpEmail, otpEmailSubject } from '~/emails/otp-email';
import { ResetPasswordEmail, resetPasswordEmailSubject } from '~/emails/reset-password-email';

import { database } from './db.server';
import { env } from './env.server';
import { sendMail } from './mail.server';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

const OTP_EXPIRES_IN = 5 * MINUTE;
const RESET_PASSWORD_EXPIRES_IN = 60 * MINUTE;
const EMAIL_CHANGE_EXPIRES_IN = 60 * MINUTE;

/**
 * Emails are sent without waiting for the SMTP server: awaiting would make the response time
 * reveal whether an address has an account. A failure is logged, not thrown.
 */
function sendInBackground(send: Promise<void>) {
  send.catch((error: unknown) => {
    console.error('Failed to send an authentication email', error);
  });
}

const googleEnabled = env.GOOGLE_CLIENT_ID !== undefined && env.GOOGLE_CLIENT_SECRET !== undefined;

/**
 * Identity and sessions. Roles and scopes live in our own tables (see `packages/core/access`).
 *
 * Accounts are created by the seed and, later, by invitations: every sign-up path is closed.
 * Cookies are `httpOnly` and `sameSite=lax`, and `secure` whenever `APP_URL` is https.
 */
export const auth = betterAuth({
  baseURL: env.APP_URL,
  secret: env.SESSION_SECRET,
  trustedOrigins: [env.APP_URL],

  database: drizzleAdapter(database.db, { provider: 'pg', schema }),

  session: {
    expiresIn: 30 * DAY,
    // The expiry is pushed back once a day while the user is active.
    updateAge: DAY,
  },

  // Changing the address takes two confirmations: a link sent to the current address approves
  // the change, then a link sent to the new one verifies it. The address only changes after the
  // second, so a stolen session alone cannot take the account over. Better Auth answers the same
  // way when the new address is already taken.
  user: {
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
        sendInBackground(
          sendMail({
            to: user.email,
            subject: approveEmailChangeSubject,
            react: ApproveEmailChangeEmail({
              newEmail,
              url,
              expiresInMinutes: EMAIL_CHANGE_EXPIRES_IN / MINUTE,
            }),
          }),
        );
      },
    },
  },
  emailVerification: {
    expiresIn: EMAIL_CHANGE_EXPIRES_IN,
    // Used for the second confirmation of an email change: `user.email` is the new address.
    sendVerificationEmail: async ({ user, url }) => {
      sendInBackground(
        sendMail({
          to: user.email,
          subject: verifyNewEmailSubject,
          react: VerifyNewEmailEmail({ url, expiresInMinutes: EMAIL_CHANGE_EXPIRES_IN / MINUTE }),
        }),
      );
    },
  },

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_EXPIRES_IN,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      sendInBackground(
        sendMail({
          to: user.email,
          subject: resetPasswordEmailSubject,
          react: ResetPasswordEmail({
            url,
            expiresInMinutes: RESET_PASSWORD_EXPIRES_IN / MINUTE,
          }),
        }),
      );
    },
  },

  // Google verifies the addresses it returns, so Better Auth links a Google sign-in to the
  // existing account with the same address (the seeded user). A provider that does not verify
  // addresses must never be added without turning this linking off.
  socialProviders: googleEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID!,
          clientSecret: env.GOOGLE_CLIENT_SECRET!,
          disableSignUp: true,
        },
      }
    : {},

  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: OTP_EXPIRES_IN,
      allowedAttempts: 3,
      disableSignUp: true,
      sendVerificationOTP: async ({ email, otp, type }) => {
        // Only sign-in codes are used: password reset goes through a link.
        if (type !== 'sign-in') return;
        sendInBackground(
          sendMail({
            to: email,
            subject: otpEmailSubject,
            react: OtpEmail({ code: otp, expiresInMinutes: OTP_EXPIRES_IN / MINUTE }),
          }),
        );
      },
    }),
  ],

  // Counters are stored in the database, so they hold across restarts and replicas.
  rateLimit: {
    storage: 'database',
    window: 60,
    max: 100,
    customRules: {
      '/sign-in/email': { window: MINUTE, max: 10 },
      '/sign-in/email-otp': { window: MINUTE, max: 10 },
      '/email-otp/send-verification-otp': { window: 5 * MINUTE, max: 5 },
      '/request-password-reset': { window: 5 * MINUTE, max: 3 },
      '/reset-password': { window: 5 * MINUTE, max: 10 },
      '/change-email': { window: 5 * MINUTE, max: 3 },
      '/change-password': { window: 5 * MINUTE, max: 5 },
    },
  },
});
