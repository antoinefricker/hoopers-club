import { randomUUID } from 'node:crypto';

import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from './client';
import { account, roleAssignments, user } from './schema';

/**
 * Local-only credentials, used when the seed variables are not set outside production. The same
 * password is shared by every account the seed creates locally, so it is refused in production.
 */
export const LOCAL_ADMIN_EMAIL = 'admin@hoopers-club.local';
export const LOCAL_ADMIN_PASSWORD = 'hoopers-club';

/** The role of a demo account, or `null` for a plain user. All of them are global. */
export type DemoRole = 'admin' | 'manager' | 'editor' | 'member';

/**
 * One account per level besides the admin, to try the access rules by hand. They use the local
 * password, so they are only created outside production (see `shouldSeedDemoAccounts`).
 */
export const DEMO_ACCOUNTS: readonly { email: string; name: string; role: DemoRole | null }[] = [
  { email: 'manager@hoopers-club.local', name: 'Gestionnaire', role: 'manager' },
  { email: 'editor@hoopers-club.local', name: 'Éditeur', role: 'editor' },
  { email: 'member@hoopers-club.local', name: 'Membre', role: 'member' },
  { email: 'user@hoopers-club.local', name: 'Utilisateur', role: null },
];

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
 * Creates an account with a password, ready to sign in, and no role. Does nothing when an
 * account with this address already exists, so running it again never changes a password.
 * Returns the id of the account and whether it was created.
 */
export async function createAccount(
  db: Database,
  { email, password }: SeedAdminInput,
  name = 'Administrateur',
): Promise<{ userId: string; result: 'created' | 'exists' }> {
  // Better Auth stores and looks up addresses in lower case.
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(user)
      .values({ id: randomUUID(), name, email: normalizedEmail, emailVerified: true })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });

    if (!created) {
      const [existing] = await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, normalizedEmail));
      return { userId: existing!.id, result: 'exists' as const };
    }

    await tx.insert(account).values({
      id: randomUUID(),
      accountId: created.id,
      providerId: 'credential',
      userId: created.id,
      password: passwordHash,
    });
    return { userId: created.id, result: 'created' as const };
  });
}

/**
 * Gives a global role to a user. Does nothing when they already have it.
 * Returns whether the role was added.
 */
export async function grantRole(
  db: Database,
  userId: string,
  role: DemoRole,
): Promise<'granted' | 'kept'> {
  const inserted = await db
    .insert(roleAssignments)
    .values({ userId, role, scopeId: null })
    .onConflictDoNothing()
    .returning({ id: roleAssignments.id });
  return inserted.length > 0 ? 'granted' : 'kept';
}

/** Gives the global `admin` role to a user. Does nothing when they already have it. */
export function grantAdmin(db: Database, userId: string): Promise<'granted' | 'kept'> {
  return grantRole(db, userId, 'admin');
}

/** The demo accounts have a published password: they are never created in production. */
export function shouldSeedDemoAccounts(source: Record<string, string | undefined>): boolean {
  return source.NODE_ENV !== 'production';
}

/**
 * Creates the demo accounts with the local password and their global role. Does nothing for an
 * account that exists, so running it again never changes a password. A role is still ensured.
 */
export async function seedDemoAccounts(
  db: Database,
  accounts: typeof DEMO_ACCOUNTS = DEMO_ACCOUNTS,
): Promise<{ email: string; account: 'created' | 'exists'; role: DemoRole | null }[]> {
  const results = [];
  for (const { email, name, role } of accounts) {
    const { userId, result } = await createAccount(
      db,
      { email, password: LOCAL_ADMIN_PASSWORD },
      name,
    );
    if (role) await grantRole(db, userId, role);
    results.push({ email, account: result, role });
  }
  return results;
}

/**
 * The first account: created with its password when it does not exist yet, and always given the
 * global `admin` role, so an account seeded before roles existed gets it on the next run.
 */
export async function seedAdmin(
  db: Database,
  input: SeedAdminInput,
): Promise<{ account: 'created' | 'exists'; admin: 'granted' | 'kept' }> {
  const { userId, result } = await createAccount(db, input);
  return { account: result, admin: await grantAdmin(db, userId) };
}
