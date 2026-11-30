import { randomUUID } from 'node:crypto';

import { createDb, schema } from '@hoopers-club/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createPurgeHandler, purgeExpiredAuthData } from './purge-expired-auth-data';

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('purgeExpiredAuthData', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: ReturnType<typeof createDb>['db'];
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });
  const suffix = randomUUID();
  const userId = `purge-test-${suffix}`;
  const now = new Date('2026-12-01T03:00:00Z');
  const before = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);
  const after = (hours: number) => new Date(now.getTime() + hours * 60 * 60 * 1000);

  const ids = {
    sessions: [`expired-${suffix}`, `valid-${suffix}`],
    verifications: [`expired-${suffix}`, `valid-${suffix}`],
    rateLimits: [`stale-${suffix}`, `fresh-${suffix}`],
  };

  async function seed() {
    await db.insert(schema.user).values({
      id: userId,
      name: 'Purge test',
      email: `${userId}@hoopers-club.local`,
    });
    await db.insert(schema.session).values([
      { id: ids.sessions[0]!, token: `t1-${suffix}`, userId, expiresAt: before(1) },
      { id: ids.sessions[1]!, token: `t2-${suffix}`, userId, expiresAt: after(1) },
    ]);
    await db.insert(schema.verification).values([
      { id: ids.verifications[0]!, identifier: `a-${suffix}`, value: '1', expiresAt: before(1) },
      { id: ids.verifications[1]!, identifier: `b-${suffix}`, value: '2', expiresAt: after(1) },
    ]);
    await db.insert(schema.rateLimit).values([
      {
        id: ids.rateLimits[0]!,
        key: `stale-${suffix}`,
        count: 3,
        lastRequest: before(2).getTime(),
      },
      {
        id: ids.rateLimits[1]!,
        key: `fresh-${suffix}`,
        count: 1,
        lastRequest: before(0.1).getTime(),
      },
    ]);
  }

  afterAll(async () => {
    // Sessions go with the user (cascade).
    await db.delete(schema.user).where(eq(schema.user.id, userId));
    await db.delete(schema.verification).where(inArray(schema.verification.id, ids.verifications));
    await db.delete(schema.rateLimit).where(inArray(schema.rateLimit.id, ids.rateLimits));
    await close();
  });

  it('removes expired rows and keeps the others', async () => {
    await seed();

    const result = await purgeExpiredAuthData(db, now);

    // Other rows of the local database may have expired too, so only the lower bound is exact.
    expect(result.sessions).toBeGreaterThanOrEqual(1);
    expect(result.verifications).toBeGreaterThanOrEqual(1);
    expect(result.rateLimits).toBeGreaterThanOrEqual(1);

    const sessions = await db
      .select({ id: schema.session.id })
      .from(schema.session)
      .where(eq(schema.session.userId, userId));
    expect(sessions.map((row) => row.id)).toEqual([ids.sessions[1]]);

    const verifications = await db
      .select({ id: schema.verification.id })
      .from(schema.verification)
      .where(inArray(schema.verification.id, ids.verifications));
    expect(verifications.map((row) => row.id)).toEqual([ids.verifications[1]]);

    const rateLimits = await db
      .select({ id: schema.rateLimit.id })
      .from(schema.rateLimit)
      .where(inArray(schema.rateLimit.id, ids.rateLimits));
    expect(rateLimits.map((row) => row.id)).toEqual([ids.rateLimits[1]]);
  });

  it('does nothing when nothing has expired', async () => {
    const result = await purgeExpiredAuthData(db, before(24 * 365));

    expect(result).toEqual({ sessions: 0, verifications: 0, rateLimits: 0 });
  });

  it('logs how much it removed', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await createPurgeHandler(db)();

    expect(log).toHaveBeenCalledWith(expect.stringContaining('[worker] purged'));
    log.mockRestore();
  });
});
