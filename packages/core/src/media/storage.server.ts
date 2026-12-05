// The object storage the media module writes to. Only this port is known to the rest of the
// module, so the S3 client can be replaced by a fake in tests and by another provider later.

/** The public bucket is read through the CDN; the private one only through signed URLs. */
export type Bucket = 'public' | 'private';

export interface ImageStorage {
  /** Writes an object, replacing any object with the same key. */
  put(bucket: Bucket, key: string, body: Buffer, contentType: string): Promise<void>;
  /** Copies an object to the same key of another bucket, keeping its content type. */
  copy(from: Bucket, to: Bucket, key: string): Promise<void>;
  /** Deletes the objects. A key that does not exist is not an error. */
  remove(bucket: Bucket, keys: readonly string[]): Promise<void>;
  /** A URL that reads an object of the private bucket, valid for `expiresInSeconds`. */
  presignedUrl(key: string, expiresInSeconds: number): Promise<string>;
  /** The URL that reads an object of the public bucket. */
  publicUrl(key: string): string;
}

/** Sent with every object of the public bucket: an image's bytes never change under its key. */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';
