import { randomUUID } from 'node:crypto';

import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';

import type { Database } from './client';
import { account, user } from './schema';

/** Local-only credentials, used when the seed variables are not set outside production. */
export const LOCAL_ADMIN_EMAIL = 'admin@hoopers-club.local';
export const LOCAL_ADMIN_PASSWORD = 'change-me-local-password';

// The password rules match the ones of the sign-in forms (see `auth.server.ts` in `apps/pwa`).
const seedSchema = z.object({
  email: z.email(),
  password: z.string().min(12).max(128),
});

export type SeedAdminInput = z.infer<typeof seedSchema>;

/**
 * Reads the first account from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
 * Outside production the local values are used when the variables are missing. In production
 * both are required and the local password is refused. The error never includes the values.
 */
export function parseSeedEnv(source: Record<string, string | undefined>): SeedAdminInput {
  const production = source.NODE_ENV === 'production';
  const email = source.SEED_ADMIN_EMAIL || (production ? undefined : LOCAL_ADMIN_EMAIL);
  const password = source.SEED_ADMIN_PASSWORD || (production ? undefined : LOCAL_ADMIN_PASSWORD);

  const result = seedSchema.safeParse({ email, password });
  if (!result.success) {
    const names = result.error.issues.map((issue) =>
      issue.path[0] === 'email' ? 'SEED_ADMIN_EMAIL' : 'SEED_ADMIN_PASSWORD',
    );
    throw new Error(
      `Invalid seed variables: ${[...new Set(names)].join(', ')}. ` +
        'The password needs 12 to 128 characters. See .env.example.',
    );
  }
  if (production && result.data.password === LOCAL_ADMIN_PASSWORD) {
    throw new Error('SEED_ADMIN_PASSWORD must not be the local default in production.');
  }
  return result.data;
}

/**
 * Creates the first account with a password, ready to sign in. Does nothing when an account
 * with this address already exists, so running it again never changes a password.
 * Returns whether the account was created.
 */
export async function seedAdmin(
  db: Database,
  { email, password }: SeedAdminInput,
): Promise<'created' | 'exists'> {
  // Better Auth stores and looks up addresses in lower case.
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(user)
      .values({
        id: randomUUID(),
        name: 'Administrateur',
        email: normalizedEmail,
        emailVerified: true,
      })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });

    if (!created) return 'exists';

    await tx.insert(account).values({
      id: randomUUID(),
      accountId: created.id,
      providerId: 'credential',
      userId: created.id,
      password: passwordHash,
    });
    return 'created';
  });
}
