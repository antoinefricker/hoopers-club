// An in-memory `ImageStorage` for tests. It is checked by the same contract as the S3 adapter.
import type { Bucket, ImageStorage } from './storage.server';

export type MemoryObject = { bucket: Bucket; contentType: string; body: Buffer };

/** Objects are keyed by `<bucket>/<key>`. */
export type MemoryStorage = ImageStorage & { objects: Map<string, MemoryObject> };

export function createMemoryStorage(): MemoryStorage {
  const objects = new Map<string, MemoryObject>();
  const id = (bucket: Bucket, key: string) => `${bucket}/${key}`;

  return {
    objects,
    async put(bucket, key, body, contentType) {
      objects.set(id(bucket, key), { bucket, contentType, body });
    },
    async copy(from, to, key) {
      const source = objects.get(id(from, key));
      if (!source) throw new Error(`No object ${id(from, key)} to copy`);
      objects.set(id(to, key), { ...source, bucket: to });
    },
    async remove(bucket, keys) {
      for (const key of keys) objects.delete(id(bucket, key));
    },
    async presignedUrl(key, expiresInSeconds) {
      return `https://memory.invalid/private/${key}?expires=${expiresInSeconds}`;
    },
    publicUrl(key) {
      return `https://memory.invalid/public/${key}`;
    },
  };
}
