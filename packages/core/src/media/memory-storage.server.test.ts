import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './memory-storage.server';
import { describeStorageContract } from './storage.contract';

describeStorageContract('memory', () => {
  const storage = createMemoryStorage();
  return {
    storage,
    publicBaseUrl: 'https://memory.invalid/public',
    async read(bucket, key) {
      const object = storage.objects.get(`${bucket}/${key}`);
      return object ? { body: object.body, contentType: object.contentType } : null;
    },
  };
});

describe('memory storage', () => {
  it('signs a private key with the lifetime it was asked for', async () => {
    const storage = createMemoryStorage();

    const url = new URL(await storage.presignedUrl('images/abc/original.png', 60));

    expect(url.pathname).toBe('/private/images/abc/original.png');
    expect(url.searchParams.get('expires')).toBe('60');
  });
});
