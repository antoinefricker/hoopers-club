// A contract that every `ImageStorage` must honour. It is run against the in-memory fake (always)
// and against the S3 adapter (when an S3 endpoint is configured), so the fake cannot drift.
import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import type { Bucket, ImageStorage } from './storage.server';

/** What a test reads back from a bucket, however the implementation exposes it. */
export type StoredObject = { body: Buffer; contentType: string | null };

export type StorageHarness = {
  storage: ImageStorage;
  /** Reads an object the way a client would, or returns `null` when it does not exist. */
  read(bucket: Bucket, key: string): Promise<StoredObject | null>;
  /** The base URL that `publicUrl` is expected to start with. */
  publicBaseUrl: string;
};

export function describeStorageContract(name: string, makeHarness: () => StorageHarness) {
  // Every run writes under its own prefix, so runs never see each other's objects.
  const prefix = `contract-${randomUUID()}`;
  const key = (label: string) => `${prefix}/${label}`;
  const body = (text: string) => Buffer.from(text);

  describe(`${name} storage contract`, () => {
    it('puts an object in the given bucket only, with its content type', async () => {
      const { storage, read } = makeHarness();
      const objectKey = key('put.txt');

      await storage.put('public', objectKey, body('hello'), 'text/plain');

      expect(await read('public', objectKey)).toEqual({
        body: body('hello'),
        contentType: 'text/plain',
      });
      expect(await read('private', objectKey)).toBeNull();
    });

    it('overwrites an object that already exists', async () => {
      const { storage, read } = makeHarness();
      const objectKey = key('overwrite.txt');

      await storage.put('private', objectKey, body('first'), 'text/plain');
      await storage.put('private', objectKey, body('second'), 'text/plain');

      expect((await read('private', objectKey))?.body).toEqual(body('second'));
    });

    it('copies an object to the other bucket, keeping its content type and the source', async () => {
      const { storage, read } = makeHarness();
      const objectKey = key('copy.webp');
      await storage.put('private', objectKey, body('image'), 'image/webp');

      await storage.copy('private', 'public', objectKey);

      expect(await read('public', objectKey)).toEqual({
        body: body('image'),
        contentType: 'image/webp',
      });
      expect(await read('private', objectKey)).not.toBeNull();
    });

    it('removes the listed keys and leaves the others', async () => {
      const { storage, read } = makeHarness();
      const a = key('remove-a.txt');
      const b = key('remove-b.txt');
      const c = key('remove-c.txt');
      for (const objectKey of [a, b, c]) {
        await storage.put('public', objectKey, body('x'), 'text/plain');
      }

      await storage.remove('public', [a, b]);

      expect(await read('public', a)).toBeNull();
      expect(await read('public', b)).toBeNull();
      expect(await read('public', c)).not.toBeNull();
    });

    it('does not fail when a key to remove does not exist', async () => {
      const { storage } = makeHarness();

      await expect(storage.remove('private', [key('never-written.txt')])).resolves.toBeUndefined();
    });

    it('does not fail when asked to remove no key at all', async () => {
      const { storage } = makeHarness();

      await expect(storage.remove('public', [])).resolves.toBeUndefined();
    });

    it('builds the public URL as the base URL followed by the key', () => {
      const { storage, publicBaseUrl } = makeHarness();

      expect(storage.publicUrl('images/abc/320.webp')).toBe(`${publicBaseUrl}/images/abc/320.webp`);
    });
  });
}
