// The S3 adapter of `ImageStorage`, for Scaleway Object Storage in production and SeaweedFS
// locally. It is built by the caller from its environment: `core` reads no environment variable.
import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { type Bucket, type ImageStorage, PUBLIC_CACHE_CONTROL } from './storage.server';

export type S3Config = {
  /** Left out for AWS itself; set for Scaleway and for the local storage. */
  endpoint?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
  /** Where public objects are read from: the CDN in production, the public bucket locally. */
  publicBaseUrl: string;
  /** Addresses buckets as `host/bucket/key`, which the local storage needs. */
  forcePathStyle: boolean;
};

/** `client` is only given by tests, to simulate a service that fails. */
export function createS3Storage(
  config: S3Config,
  client: S3Client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  }),
): ImageStorage {
  const bucketName = (bucket: Bucket) =>
    bucket === 'public' ? config.publicBucket : config.privateBucket;
  const baseUrl = config.publicBaseUrl.replace(/\/+$/, '');

  return {
    async put(bucket, key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName(bucket),
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: bucket === 'public' ? PUBLIC_CACHE_CONTROL : undefined,
        }),
      );
    },

    async copy(from, to, key) {
      const source = await client.send(
        new HeadObjectCommand({ Bucket: bucketName(from), Key: key }),
      );
      await client.send(
        new CopyObjectCommand({
          Bucket: bucketName(to),
          Key: key,
          CopySource: encodeURI(`${bucketName(from)}/${key}`),
          // Metadata is replaced, not copied, so the destination gets the headers of its bucket.
          MetadataDirective: 'REPLACE',
          ContentType: source.ContentType,
          CacheControl: to === 'public' ? PUBLIC_CACHE_CONTROL : undefined,
        }),
      );
    },

    async remove(bucket, keys) {
      if (keys.length === 0) return;
      const result = await client.send(
        new DeleteObjectsCommand({
          Bucket: bucketName(bucket),
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      // The service answers 200 even when some keys were not deleted: it lists them in the body.
      if (result.Errors?.length) {
        const failures = result.Errors.map((error) => `${error.Key}: ${error.Code}`).join(', ');
        throw new Error(`The storage did not delete ${failures}`);
      }
    },

    presignedUrl(key, expiresInSeconds) {
      return getSignedUrl(
        client,
        new GetObjectCommand({ Bucket: config.privateBucket, Key: key }),
        { expiresIn: expiresInSeconds },
      );
    },

    publicUrl(key) {
      return `${baseUrl}/${key}`;
    },
  };
}
