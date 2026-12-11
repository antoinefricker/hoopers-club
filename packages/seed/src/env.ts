// What the two commands need from the environment: the production guard, the first admin and the
// object storage.
import { createS3Storage } from '@hoopers-club/core/media/s3-storage.server';
import type { ImageStorage } from '@hoopers-club/core/media/storage.server';
import { shouldSeedDemoAccounts } from '@hoopers-club/db/seed-admin';

/**
 * Stops in production, with the same check as the demo accounts: the demo carries accounts with a
 * published password and is never meant for a real site.
 */
export function assertNotProduction(source: Record<string, string | undefined>, command: string) {
  if (!shouldSeedDemoAccounts(source)) {
    throw new Error(`${command} is for local and test databases: it does not run in production.`);
  }
}

/** The object storage of the media library, built from the `S3_*` variables like the app does. */
export function storageFromEnv(source: Record<string, string | undefined>): ImageStorage {
  return createS3Storage({
    endpoint: source.S3_ENDPOINT,
    region: source.S3_REGION ?? 'us-east-1',
    accessKeyId: source.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: source.S3_SECRET_ACCESS_KEY ?? '',
    publicBucket: source.S3_PUBLIC_BUCKET ?? '',
    privateBucket: source.S3_PRIVATE_BUCKET ?? '',
    publicBaseUrl: source.S3_PUBLIC_BASE_URL ?? '',
    forcePathStyle: source.S3_FORCE_PATH_STYLE === 'true',
  });
}
