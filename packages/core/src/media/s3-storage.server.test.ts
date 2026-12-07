import { randomUUID } from 'node:crypto';

import type { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';

import { createS3Storage, type S3Config } from './s3-storage.server';
import { describeStorageContract } from './storage.contract';

/** The local object storage of `docker-compose.yml`, configured by the repository `.env`. */
function configFromEnv(): S3Config {
  const env = process.env;
  return {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION ?? 'us-east-1',
    accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
    publicBucket: env.S3_PUBLIC_BUCKET ?? '',
    privateBucket: env.S3_PRIVATE_BUCKET ?? '',
    publicBaseUrl: env.S3_PUBLIC_BASE_URL ?? '',
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
  };
}

// These tests write to the local object storage, so they only run when S3_ENDPOINT is set.
describe.skipIf(!process.env.S3_ENDPOINT)('s3 storage', () => {
  const config = configFromEnv();
  const storage = createS3Storage(config);

  async function fetchObject(url: string) {
    const response = await fetch(url);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Unexpected status ${response.status} for ${url}`);
    return {
      body: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type'),
      cacheControl: response.headers.get('cache-control'),
    };
  }

  describeStorageContract('s3', () => ({
    storage,
    publicBaseUrl: config.publicBaseUrl,
    async read(bucket, key) {
      const url =
        bucket === 'public' ? storage.publicUrl(key) : await storage.presignedUrl(key, 60);
      const object = await fetchObject(url);
      return object && { body: object.body, contentType: object.contentType };
    },
  }));

  const key = (label: string) => `contract-${randomUUID()}/${label}`;

  it('serves public objects with a one year immutable cache header', async () => {
    const objectKey = key('cached.webp');
    await storage.put('public', objectKey, Buffer.from('x'), 'image/webp');

    const object = await fetchObject(storage.publicUrl(objectKey));

    expect(object?.cacheControl).toBe('public, max-age=31536000, immutable');
  });

  it('keeps the immutable cache header when an object is copied to the public bucket', async () => {
    const objectKey = key('copied.webp');
    await storage.put('private', objectKey, Buffer.from('x'), 'image/webp');

    await storage.copy('private', 'public', objectKey);

    const object = await fetchObject(storage.publicUrl(objectKey));
    expect(object?.cacheControl).toBe('public, max-age=31536000, immutable');
  });

  it('does not let anyone read the private bucket without a signed URL', async () => {
    const objectKey = key('secret.txt');
    await storage.put('private', objectKey, Buffer.from('secret'), 'text/plain');
    const signed = new URL(await storage.presignedUrl(objectKey, 60));

    const unsigned = await fetch(`${signed.origin}${signed.pathname}`);

    expect(unsigned.status).toBe(403);
  });

  it('stops honouring a signed URL once it has expired', async () => {
    const objectKey = key('expiring.txt');
    await storage.put('private', objectKey, Buffer.from('soon gone'), 'text/plain');
    const url = await storage.presignedUrl(objectKey, 1);
    expect((await fetch(url)).status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 2500));

    expect((await fetch(url)).status).toBe(403);
  });
});

describe('s3 storage, when the service refuses to delete a key', () => {
  const config: S3Config = {
    endpoint: 'http://localhost:1',
    region: 'us-east-1',
    accessKeyId: 'key',
    secretAccessKey: 'secret',
    publicBucket: 'public-bucket',
    privateBucket: 'private-bucket',
    publicBaseUrl: 'http://localhost:1/public-bucket',
    forcePathStyle: true,
  };

  // DeleteObjects answers 200 even when it deleted nothing: the failures are listed in the body.
  const clientRefusing = (code: string) =>
    ({
      send: async () => ({ Errors: [{ Key: 'images/a/320.webp', Code: code, Message: 'no' }] }),
    }) as unknown as S3Client;

  it('does not report success, since the object is still there', async () => {
    const storage = createS3Storage(config, clientRefusing('AccessDenied'));

    await expect(storage.remove('public', ['images/a/320.webp'])).rejects.toThrow(/AccessDenied/);
  });
});
