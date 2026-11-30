import { randomUUID } from 'node:crypto';

import { verifyPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb } from './client';
import { account, user } from './schema';
import { LOCAL_ADMIN_EMAIL, LOCAL_ADMIN_PASSWORD, parseSeedEnv, seedAdmin } from './seed-admin';

describe('parseSeedEnv', () => {
  const password = 'a-password-of-12-chars-or-more';

  it('reads the email and the password', () => {
    expect(
      parseSeedEnv({ SEED_ADMIN_EMAIL: 'boss@club.example', SEED_ADMIN_PASSWORD: password }),
    ).toEqual({ email: 'boss@club.example', password });
  });

  it('falls back to the local account outside production', () => {
    expect(parseSeedEnv({})).toEqual({
      email: LOCAL_ADMIN_EMAIL,
      password: LOCAL_ADMIN_PASSWORD,
    });
  });

  it('treats empty values as missing', () => {
    expect(parseSeedEnv({ SEED_ADMIN_EMAIL: '', SEED_ADMIN_PASSWORD: '' })).toEqual({
      email: LOCAL_ADMIN_EMAIL,
      password: LOCAL_ADMIN_PASSWORD,
    });
  });

  it('requires both values in production', () => {
    expect(() => parseSeedEnv({ NODE_ENV: 'production' })).toThrow(
      'SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD',
    );
  });

  it('refuses the local password in production', () => {
    expect(() =>
      parseSeedEnv({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: 'boss@club.example',
        SEED_ADMIN_PASSWORD: LOCAL_ADMIN_PASSWORD,
      }),
    ).toThrow('local default');
  });

  it('accepts a real password in production', () => {
    expect(
      parseSeedEnv({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: 'boss@club.example',
        SEED_ADMIN_PASSWORD: password,
      }),
    ).toEqual({ email: 'boss@club.example', password });
  });

  it.each([
    ['an invalid email', { SEED_ADMIN_EMAIL: 'not-an-email', SEED_ADMIN_PASSWORD: password }],
    ['a short password', { SEED_ADMIN_EMAIL: 'boss@club.example', SEED_ADMIN_PASSWORD: 'short' }],
  ])('rejects %s without echoing it', (_label, source) => {
    const attempt = () => parseSeedEnv(source);

    expect(attempt).toThrow('Invalid seed variables');
    expect(attempt).not.toThrow(source.SEED_ADMIN_PASSWORD);
  });
});

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('seedAdmin', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: ReturnType<typeof createDb>['db'];
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });
  const email = `seed-test-${randomUUID()}@hoopers-club.local`;
  const password = 'a-password-of-12-chars-or-more';

  afterAll(async () => {
    // The account rows go with the user (cascade).
    await db.delete(user).where(eq(user.email, email));
    await close();
  });

  it('creates a verified user with a password that can sign in, then does nothing twice', async () => {
    expect(await seedAdmin(db, { email: email.toUpperCase(), password })).toBe('created');
    expect(await seedAdmin(db, { email, password: 'another-password-entirely' })).toBe('exists');

    const users = await db.select().from(user).where(eq(user.email, email));
    expect(users).toHaveLength(1);
    expect(users[0]!.emailVerified).toBe(true);

    const accounts = await db.select().from(account).where(eq(account.userId, users[0]!.id));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]!.providerId).toBe('credential');
    // The second run did not replace the password.
    expect(await verifyPassword({ hash: accounts[0]!.password!, password })).toBe(true);
  });
});
