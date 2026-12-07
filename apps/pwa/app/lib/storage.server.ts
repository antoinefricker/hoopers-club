import { createS3Storage } from '@hoopers-club/core/media/s3-storage.server';

import { env } from './env.server';

/** The object storage of the media library, built once from the environment. */
export const storage = createS3Storage({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  publicBucket: env.S3_PUBLIC_BUCKET,
  privateBucket: env.S3_PRIVATE_BUCKET,
  publicBaseUrl: env.S3_PUBLIC_BASE_URL,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
});
