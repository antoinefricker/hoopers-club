import { crc32, deflateSync } from 'node:zlib';

import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';

import { ALLOWED_TYPES, MAX_PIXELS, MAX_UPLOAD_BYTES } from './constants';
import { MediaError } from './errors';
import { processImage, storedContentType, variantKey } from './process.server';

const COLOR = '#2a7fff';

/** A plain image of the given size, in the given format. */
function makeImage(
  format: 'jpeg' | 'png' | 'webp',
  width = 64,
  height = 48,
  configure: (image: Sharp) => Sharp = (image) => image,
): Promise<Buffer> {
  const image = sharp({ create: { width, height, channels: 3, background: COLOR } });
  return configure(image.toFormat(format)).toBuffer();
}

/** Runs `processImage` and returns the code of the `MediaError` it throws. */
async function codeOf(bytes: Buffer): Promise<string> {
  try {
    await processImage(bytes);
  } catch (error) {
    if (error instanceof MediaError) return error.code;
    throw error;
  }
  throw new Error('The image was accepted, but it should have been refused');
}

/**
 * A PNG that claims a size but holds almost no pixel data: its header is valid, so the dimensions
 * can be read, and decoding it would fail.
 */
function pngClaimingSize(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8); // 8 bits, grey, deflate, no filter, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(16))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('processImage', () => {
  describe('refuses what is not a usable image', () => {
    it('refuses a text file named photo.jpg', async () => {
      expect(await codeOf(Buffer.from('this is not an image, whatever its name says'))).toBe(
        'unsupported_format',
      );
    });

    it('refuses an SVG', async () => {
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');

      expect(await codeOf(svg)).toBe('unsupported_format');
    });

    it('refuses a PDF', async () => {
      expect(await codeOf(Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'))).toBe(
        'unsupported_format',
      );
    });

    it('refuses a GIF', async () => {
      const gif = await sharp({ create: { width: 8, height: 8, channels: 3, background: COLOR } })
        .gif()
        .toBuffer();

      expect(await codeOf(gif)).toBe('unsupported_format');
    });

    it('refuses an empty buffer', async () => {
      expect(await codeOf(Buffer.alloc(0))).toBe('empty');
    });

    it('refuses a JPEG that is cut short', async () => {
      const jpeg = await makeImage('jpeg', 400, 300);

      expect(await codeOf(jpeg.subarray(0, Math.floor(jpeg.length / 2)))).toBe('unreadable_image');
    });

    it('refuses more than 10 MB without decoding it', async () => {
      const started = Date.now();

      expect(await codeOf(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).toBe('too_large');
      expect(Date.now() - started).toBeLessThan(500);
    });

    it('does not count exactly 10 MB as too large', async () => {
      // The size limit is inclusive: a buffer at the limit gets past the size check and fails
      // later, for what it is (not an image), not for its size.
      expect(await codeOf(Buffer.alloc(MAX_UPLOAD_BYTES))).toBe('unsupported_format');
    });

    it('refuses an image above 40 megapixels before decoding it', async () => {
      // 30 000 x 30 000 pixels is 900 megapixels. The file holds almost no pixel data, so a
      // decoder would call it unreadable: the pixel limit must be checked from the header.
      const started = Date.now();

      expect(await codeOf(pngClaimingSize(30_000, 30_000))).toBe('too_many_pixels');
      expect(Date.now() - started).toBeLessThan(500);
    });

    it('does not count exactly 40 megapixels as too many', async () => {
      expect(MAX_PIXELS).toBe(40_000_000);
      // 8 000 x 5 000 is exactly 40 megapixels: the header passes the check, and since the file
      // holds almost no pixel data it is then refused as unreadable, not as too large.
      expect(await codeOf(pngClaimingSize(8_000, 5_000))).toBe('unreadable_image');
    });

    it('refuses an animated WebP', async () => {
      // The two frames differ: the encoder merges identical ones into a single still image.
      const frame = (background: string) =>
        sharp({ create: { width: 8, height: 8, channels: 3, background } })
          .png()
          .toBuffer();
      const animated = await sharp([await frame('#ff0000'), await frame('#0000ff')], {
        join: { animated: true },
      })
        .webp({ delay: [100, 100], loop: 0 })
        .toBuffer();

      expect(await codeOf(animated)).toBe('unsupported_format');
    });
  });

  describe('keeps the image and rebuilds the files', () => {
    it('keeps the format of the original and reports its size', async () => {
      for (const [format, mimeType] of [
        ['jpeg', 'image/jpeg'],
        ['png', 'image/png'],
        ['webp', 'image/webp'],
      ] as const) {
        const result = await processImage(await makeImage(format, 64, 48));

        expect(result.mimeType).toBe(mimeType);
        expect((await sharp(result.original).metadata()).format).toBe(format);
        expect({ width: result.width, height: result.height }).toEqual({ width: 64, height: 48 });
      }
    });

    it('removes the EXIF metadata, GPS included, and keeps the image upright', async () => {
      // A 40 x 20 photo that a phone saved with orientation 6 (to be turned a quarter turn).
      const photo = await makeImage('jpeg', 40, 20, (image) =>
        image
          .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 0/1' } })
          .withMetadata({ orientation: 6 }),
      );
      const before = await sharp(photo).metadata();
      expect(before.exif).toBeDefined();
      expect(before.orientation).toBe(6);

      const result = await processImage(photo);

      const original = await sharp(result.original).metadata();
      expect(original.exif).toBeUndefined();
      expect(original.orientation).toBeUndefined();
      expect({ width: original.width, height: original.height }).toEqual({
        width: 20,
        height: 40,
      });
      expect({ width: result.width, height: result.height }).toEqual({ width: 20, height: 40 });
      for (const variant of result.variants) {
        expect((await sharp(variant.body).metadata()).exif).toBeUndefined();
      }
    });

    it('makes the 320, 800 and 1600 variants in WebP', async () => {
      const result = await processImage(await makeImage('png', 3200, 1600));

      expect(result.variants.map((variant) => variant.variant)).toEqual(['320', '800', '1600']);
      for (const variant of result.variants) {
        const metadata = await sharp(variant.body).metadata();
        expect(metadata.format).toBe('webp');
        expect(metadata.width).toBe(Number(variant.variant));
        expect(metadata.height).toBe(Number(variant.variant) / 2);
      }
    });

    it('never enlarges an image', async () => {
      const result = await processImage(await makeImage('jpeg', 500, 250));

      const widths = await Promise.all(
        result.variants.map(async (variant) => (await sharp(variant.body).metadata()).width),
      );
      expect(widths).toEqual([320, 500, 500]);
    });
  });
});

describe('variantKey', () => {
  const id = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';

  it('names the original after its format', () => {
    expect(variantKey(id, 'original', 'image/jpeg')).toBe(`images/${id}/original.jpg`);
    expect(variantKey(id, 'original', 'image/png')).toBe(`images/${id}/original.png`);
    expect(variantKey(id, 'original', 'image/webp')).toBe(`images/${id}/original.webp`);
  });

  it('names every variant a WebP file, whatever the original is', () => {
    expect(variantKey(id, '320', 'image/png')).toBe(`images/${id}/320.webp`);
    expect(variantKey(id, '800', 'image/jpeg')).toBe(`images/${id}/800.webp`);
    expect(variantKey(id, '1600', 'image/webp')).toBe(`images/${id}/1600.webp`);
  });
});

describe('storedContentType', () => {
  it('is the type of the original, and WebP for every variant', () => {
    expect(storedContentType('original', 'image/png')).toBe('image/png');
    expect(storedContentType('original', 'image/jpeg')).toBe('image/jpeg');
    expect(storedContentType('320', 'image/png')).toBe('image/webp');
    expect(storedContentType('1600', 'image/jpeg')).toBe('image/webp');
  });
});

describe('ALLOWED_TYPES', () => {
  it('lists exactly JPEG, PNG and WebP', () => {
    expect([...ALLOWED_TYPES]).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });
});
