import { randomUUID } from 'node:crypto';

import { verifyPassword } from 'better-auth/crypto';
import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb } from './client';
import { account, roleAssignments, user } from './schema';
import {
  createAccount,
  grantAdmin,
  LOCAL_ADMIN_EMAIL,
  LOCAL_ADMIN_PASSWORD,
  parseSeedEnv,
  seedAdmin,
} from './seed-admin';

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
describe.skipIf(!process.env.DATABASE_URL)('seed (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: ReturnType<typeof createDb>['db'];
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID();
  const emailOf = (label: string) => `seed-test-${label}-${suffix}@hoopers-club.local`;
  const password = 'a-password-of-12-chars-or-more';

  afterAll(async () => {
    // The account rows and the assignments go with the user (cascade).
    await db.delete(user).where(like(user.email, `%-${suffix}@%`));
    await close();
  });

  const assignmentsOf = (userId: string) =>
    db.select().from(roleAssignments).where(eq(roleAssignments.userId, userId));

  describe('createAccount', () => {
    it('creates a verified user with a password that can sign in, and no role', async () => {
      const email = emailOf('plain');

      const { userId, result } = await createAccount(db, { email: email.toUpperCase(), password });

      expect(result).toBe('created');
      const [created] = await db.select().from(user).where(eq(user.id, userId));
      expect(created).toMatchObject({ email, emailVerified: true });
      const [credential] = await db.select().from(account).where(eq(account.userId, userId));
      expect(credential!.providerId).toBe('credential');
      expect(await verifyPassword({ hash: credential!.password!, password })).toBe(true);
      expect(await assignmentsOf(userId)).toEqual([]);
    });

    it('does nothing when the account exists, and never replaces a password', async () => {
      const email = emailOf('again');
      const first = await createAccount(db, { email, password });

      const second = await createAccount(db, { email, password: 'another-password-entirely' });

      expect(second).toEqual({ userId: first.userId, result: 'exists' });
      const accounts = await db.select().from(account).where(eq(account.userId, first.userId));
      expect(accounts).toHaveLength(1);
      expect(await verifyPassword({ hash: accounts[0]!.password!, password })).toBe(true);
    });
  });

  describe('grantAdmin', () => {
    it('gives the global admin role once', async () => {
      const { userId } = await createAccount(db, { email: emailOf('grant'), password });

      expect(await grantAdmin(db, userId)).toBe('granted');
      expect(await grantAdmin(db, userId)).toBe('kept');

      expect(await assignmentsOf(userId)).toEqual([
        expect.objectContaining({ role: 'admin', scopeId: null }),
      ]);
    });
  });

  describe('seedAdmin', () => {
    it('creates the account with the admin role, then does nothing twice', async () => {
      const email = emailOf('first');

      const first = await seedAdmin(db, { email, password });
      const second = await seedAdmin(db, { email, password: 'another-password-entirely' });

      expect(first).toEqual({ account: 'created', admin: 'granted' });
      expect(second).toEqual({ account: 'exists', admin: 'kept' });
      const [found] = await db.select().from(user).where(eq(user.email, email));
      expect(await assignmentsOf(found!.id)).toHaveLength(1);
      const accounts = await db.select().from(account).where(eq(account.userId, found!.id));
      expect(accounts).toHaveLength(1);
      expect(await verifyPassword({ hash: accounts[0]!.password!, password })).toBe(true);
    });

    it('gives the role to an account that was seeded before roles existed', async () => {
      const email = emailOf('legacy');
      const { userId } = await createAccount(db, { email, password });
      expect(await assignmentsOf(userId)).toEqual([]);

      const result = await seedAdmin(db, { email, password });

      expect(result).toEqual({ account: 'exists', admin: 'granted' });
      expect(await assignmentsOf(userId)).toHaveLength(1);
    });
  });
});
