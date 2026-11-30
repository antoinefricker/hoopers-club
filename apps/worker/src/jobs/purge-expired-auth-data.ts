import { type Database, schema } from '@hoopers-club/db';
import { lt } from 'drizzle-orm';

export const PURGE_QUEUE = 'purge-expired-auth-data';

/** Every day at 03:00 (Europe/Paris, see the schedule options). */
export const PURGE_CRON = '0 3 * * *';

/**
 * Rate limit counters older than this are useless: the longest window is a few minutes.
 * One hour leaves a wide margin.
 */
const RATE_LIMIT_RETENTION_MS = 60 * 60 * 1000;

export type PurgeResult = { sessions: number; verifications: number; rateLimits: number };

/**
 * Deletes what authentication no longer needs: expired sessions, expired verifications
 * (one-time passwords and reset tokens) and stale rate limit counters.
 */
export async function purgeExpiredAuthData(db: Database, now = new Date()): Promise<PurgeResult> {
  const [sessions, verifications, rateLimits] = await Promise.all([
    db
      .delete(schema.session)
      .where(lt(schema.session.expiresAt, now))
      .returning({ id: schema.session.id }),
    db
      .delete(schema.verification)
      .where(lt(schema.verification.expiresAt, now))
      .returning({ id: schema.verification.id }),
    db
      .delete(schema.rateLimit)
      .where(lt(schema.rateLimit.lastRequest, now.getTime() - RATE_LIMIT_RETENTION_MS))
      .returning({ id: schema.rateLimit.id }),
  ]);

  return {
    sessions: sessions.length,
    verifications: verifications.length,
    rateLimits: rateLimits.length,
  };
}

/** The pg-boss handler of the daily purge. A failure is thrown so that pg-boss records it. */
export function createPurgeHandler(db: Database) {
  return async function handlePurge(): Promise<void> {
    const { sessions, verifications, rateLimits } = await purgeExpiredAuthData(db);
    console.log(
      `[worker] purged ${sessions} expired sessions, ${verifications} expired verifications ` +
        `and ${rateLimits} stale rate limit counters`,
    );
  };
}
