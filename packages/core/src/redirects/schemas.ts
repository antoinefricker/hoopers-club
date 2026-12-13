import { z } from 'zod';

import { RedirectError } from './errors';

export const MAX_REDIRECT_PATH_LENGTH = 300;

/** What an admin gives for a redirect. The path is checked and normalized by `checkRedirectPath`. */
export const redirectInputSchema = z.strictObject({
  fromPath: z.string().trim().max(MAX_REDIRECT_PATH_LENGTH),
  pageId: z.uuid(),
});

export type RedirectInput = z.infer<typeof redirectInputSchema>;

export function parseRedirectInput(raw: unknown): RedirectInput {
  const parsed = redirectInputSchema.safeParse(raw);
  if (!parsed.success) throw new RedirectError('invalid_input');
  return parsed.data;
}
