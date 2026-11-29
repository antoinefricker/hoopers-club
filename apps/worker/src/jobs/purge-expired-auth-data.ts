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

/**
 * Invitations are kept for a while after they expire, so that the administration can still
 * resend one that just ran out. After this, they are history and go (accepted ones included:
 * `role_assignments.created_by` already records who gave a role).
 */
const INVITATION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export type PurgeResult = {
  sessions: number;
  verifications: number;
  rateLimits: number;
  invitations: number;
};

/**
 * Deletes what authentication no longer needs: expired sessions, expired verifications
 * (one-time passwords and reset tokens), stale rate limit counters and invitations that expired
 * more than 30 days ago.
 */
export async function purgeExpiredAuthData(db: Database, now = new Date()): Promise<PurgeResult> {
  const [sessions, verifications, rateLimits, expiredInvitations] = await Promise.all([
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
    db
      .delete(schema.invitations)
      .where(lt(schema.invitations.expiresAt, new Date(now.getTime() - INVITATION_RETENTION_MS)))
      .returning({ id: schema.invitations.id }),
  ]);

  return {
    sessions: sessions.length,
    verifications: verifications.length,
    rateLimits: rateLimits.length,
    invitations: expiredInvitations.length,
  };
}

/** The pg-boss handler of the daily purge. A failure is thrown so that pg-boss records it. */
export function createPurgeHandler(db: Database) {
  return async function handlePurge(): Promise<void> {
    const { sessions, verifications, rateLimits, invitations } = await purgeExpiredAuthData(db);
    console.log(
      `[worker] purged ${sessions} expired sessions, ${verifications} expired verifications, ` +
        `${rateLimits} stale rate limit counters and ${invitations} old invitations`,
    );
  };
}
