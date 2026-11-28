export const HEARTBEAT_QUEUE = 'heartbeat';

/** Every minute. */
export const HEARTBEAT_CRON = '* * * * *';

/**
 * Proves that scheduling and processing work end to end.
 * Real jobs (scheduled publishing, push sending) replace it as they are built.
 */
export async function handleHeartbeat(): Promise<void> {
  console.log(`[worker] heartbeat ${new Date().toISOString()}`);
}
