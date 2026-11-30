import { createDb } from '@hoopers-club/db';
import { PgBoss } from 'pg-boss';

import { readEnv } from './env';
import { handleHeartbeat, HEARTBEAT_CRON, HEARTBEAT_QUEUE } from './jobs/heartbeat';
import { createPurgeHandler, PURGE_CRON, PURGE_QUEUE } from './jobs/purge-expired-auth-data';

/** Time given to running jobs to finish when the worker is asked to stop. */
const SHUTDOWN_TIMEOUT_MS = 25_000;

async function main() {
  const { databaseUrl } = readEnv();

  const { db, close: closeDatabase } = createDb(databaseUrl);
  const boss = new PgBoss(databaseUrl);
  boss.on('error', (error) => console.error(`[worker] pg-boss error: ${error.message}`));

  // The first start creates pg-boss's own schema, so the database user must be allowed to.
  await boss.start();

  await boss.createQueue(HEARTBEAT_QUEUE);
  await boss.work(HEARTBEAT_QUEUE, handleHeartbeat);
  await boss.schedule(HEARTBEAT_QUEUE, HEARTBEAT_CRON);

  await boss.createQueue(PURGE_QUEUE);
  await boss.work(PURGE_QUEUE, createPurgeHandler(db));
  // `missed: 'once'` runs the purge after a restart if the worker was down at 03:00.
  await boss.schedule(PURGE_QUEUE, PURGE_CRON, undefined, { tz: 'Europe/Paris', missed: 'once' });

  console.log('[worker] started');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] received ${signal}, shutting down`);
    try {
      await boss.stop({ graceful: true, timeout: SHUTDOWN_TIMEOUT_MS });
      await closeDatabase();
      console.log('[worker] stopped');
      process.exit(0);
    } catch (error) {
      console.error(`[worker] shutdown failed: ${error instanceof Error ? error.message : error}`);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  console.error(`[worker] failed to start: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
