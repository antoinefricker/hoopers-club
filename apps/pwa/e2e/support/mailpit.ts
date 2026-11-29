import { expect } from '@playwright/test';

const baseUrl =
  process.env.MAILPIT_URL ?? `http://localhost:${process.env.MAILPIT_UI_PORT ?? 8026}`;

type MailpitMessage = { ID: string; Subject: string };

async function search(to: string): Promise<MailpitMessage[]> {
  const response = await fetch(`${baseUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  expect(response.ok, 'Mailpit must be running (make services-up)').toBe(true);
  return ((await response.json()) as { messages: MailpitMessage[] }).messages;
}

/** Waits for an email to this address and returns its plain-text body. */
export async function waitForEmail(to: string, subject: RegExp): Promise<string> {
  let found: MailpitMessage | undefined;
  await expect
    .poll(
      async () => {
        found = (await search(to)).find((message) => subject.test(message.Subject));
        return found !== undefined;
      },
      { message: `an email "${subject}" to ${to}`, timeout: 10_000 },
    )
    .toBe(true);

  const response = await fetch(`${baseUrl}/api/v1/message/${found!.ID}`);
  return ((await response.json()) as { Text: string }).Text;
}

/** How many emails were sent to this address. */
export async function countEmails(to: string): Promise<number> {
  return (await search(to)).length;
}

/** The 6-digit code of a one-time password email. */
export function extractCode(body: string): string {
  const code = body.match(/\b\d{6}\b/)?.[0];
  expect(code, 'a 6-digit code in the email').toBeDefined();
  return code!;
}

/** The link of a password reset email. */
export function extractResetLink(body: string): string {
  const link = body.match(/https?:\/\/\S+\/api\/auth\/reset-password\/\S+/)?.[0];
  expect(link, 'a reset link in the email').toBeDefined();
  return link!;
}

/** Forgets the emails sent to this address, so that the next wait only sees new ones. */
export async function clearEmails(to: string): Promise<void> {
  await fetch(`${baseUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`, {
    method: 'DELETE',
  });
}

/** The link of an invitation email. */
export function extractInvitationLink(body: string): string {
  const link = body.match(/https?:\/\/\S+\/auth\/invitation\/\S+/)?.[0];
  expect(link, 'an invitation link in the email').toBeDefined();
  return link!;
}

/** The link of an email-change email (the approval, then the confirmation of the new address). */
export function extractEmailChangeLink(body: string): string {
  const link = body.match(/https?:\/\/\S+\/api\/auth\/verify-email\S+/)?.[0];
  expect(link, 'a confirmation link in the email').toBeDefined();
  return link!;
}
