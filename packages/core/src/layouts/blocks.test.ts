import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { galleryBlock } from './blocks/gallery';
import { markdownBlock } from './blocks/markdown';
import { playBlock } from './blocks/play';
import { separatorBlock } from './blocks/separator';
import { MAX_GALLERY_IMAGES, MAX_MARKDOWN_LENGTH } from './constants';

describe.each([
  ['markdown', markdownBlock],
  ['separator', separatorBlock],
  ['gallery', galleryBlock],
  ['play', playBlock],
])('the %s block', (type, block) => {
  it('is named after its type and has a French label', () => {
    expect(block.type).toBe(type);
    expect(block.label).not.toBe('');
  });

  it('accepts its own initial data', () => {
    expect(block.dataSchema.safeParse(block.initialData()).success).toBe(true);
  });

  it('refuses a key it does not know', () => {
    const data = { ...(block.initialData() as object), unexpected: true };
    expect(block.dataSchema.safeParse(data).success).toBe(false);
  });

  it('refuses data that is not an object', () => {
    for (const data of [null, 'text', 12, []]) {
      expect(block.dataSchema.safeParse(data).success).toBe(false);
    }
  });

  it('gives a new copy of its initial data each time', () => {
    expect(block.initialData()).not.toBe(block.initialData());
  });
});

describe('the markdown block', () => {
  it('accepts a text up to the limit and refuses one character more', () => {
    const atLimit = { markdown: 'a'.repeat(MAX_MARKDOWN_LENGTH) };
    expect(markdownBlock.dataSchema.safeParse(atLimit).success).toBe(true);

    const result = markdownBlock.dataSchema.safeParse({ markdown: `${atLimit.markdown}a` });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('20 000');
  });

  it('accepts an empty text, since a new block starts empty', () => {
    expect(markdownBlock.dataSchema.safeParse({ markdown: '' }).success).toBe(true);
  });

  it('refuses a text that is not a string', () => {
    expect(markdownBlock.dataSchema.safeParse({ markdown: 12 }).success).toBe(false);
  });

  it('uses no image', () => {
    expect(markdownBlock.imageIds({ markdown: '![x](https://example.com/p.png)' })).toEqual([]);
  });
});

describe('the separator block', () => {
  it('accepts an empty object only', () => {
    expect(separatorBlock.dataSchema.safeParse({}).success).toBe(true);
    expect(separatorBlock.dataSchema.safeParse({ style: 'dashed' }).success).toBe(false);
  });

  it('uses no image', () => {
    expect(separatorBlock.imageIds({})).toEqual([]);
  });
});

describe('the gallery block', () => {
  const ids = (count: number) => Array.from({ length: count }, () => randomUUID());

  it('accepts no image, which is how a new gallery starts', () => {
    expect(galleryBlock.dataSchema.safeParse({ imageIds: [] }).success).toBe(true);
  });

  it('accepts up to 24 images and refuses 25', () => {
    expect(galleryBlock.dataSchema.safeParse({ imageIds: ids(MAX_GALLERY_IMAGES) }).success).toBe(
      true,
    );
    expect(
      galleryBlock.dataSchema.safeParse({ imageIds: ids(MAX_GALLERY_IMAGES + 1) }).success,
    ).toBe(false);
  });

  it('refuses an id that is not a uuid', () => {
    expect(galleryBlock.dataSchema.safeParse({ imageIds: ['not-an-id'] }).success).toBe(false);
  });

  it('refuses the same image twice', () => {
    const id = randomUUID();
    const result = galleryBlock.dataSchema.safeParse({ imageIds: [id, randomUUID(), id] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('une seule fois');
  });

  it('returns the images it uses, in order', () => {
    const imageIds = ids(3);
    expect(galleryBlock.imageIds({ imageIds })).toEqual(imageIds);
  });
});

describe('the play block', () => {
  it('starts with no play, which is not rendered', () => {
    expect(playBlock.initialData()).toEqual({ playId: null });
    expect(playBlock.dataSchema.safeParse({ playId: null }).success).toBe(true);
  });

  it('accepts the id of a play and refuses anything else', () => {
    expect(playBlock.dataSchema.safeParse({ playId: randomUUID() }).success).toBe(true);
    expect(playBlock.dataSchema.safeParse({ playId: 'not-an-id' }).success).toBe(false);
    expect(playBlock.dataSchema.safeParse({ playId: 12 }).success).toBe(false);
    expect(playBlock.dataSchema.safeParse({}).success).toBe(false);
  });

  it('uses no image', () => {
    expect(playBlock.imageIds({ playId: randomUUID() })).toEqual([]);
  });

  it('resolves to no play without touching the database when none is picked', async () => {
    const context = { db: null, storage: null, viewer: null, subject: { scopeId: null } };
    expect(await playBlock.resolve?.({ playId: null }, context as never)).toEqual({ play: null });
  });
});
