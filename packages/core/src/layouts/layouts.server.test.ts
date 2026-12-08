import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Actor, Assignment, Role } from '../access/types';
import { createMemoryStorage } from '../media/memory-storage.server';
import { builtInBlocks } from './blocks';
import { LayoutError } from './errors';
import { getLayoutForEditing, getLayoutForViewer } from './queries.server';
import { type BlockDefinition, blockRegistry, createBlockRegistry } from './registry';
import type { ContentType, LayoutSubject } from './types';

const { layouts, layoutBlocks, layoutBlockTypes, images, scopes } = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('layouts module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  const storage = createMemoryStorage();
  const layoutIds: string[] = [];
  const scopeIds: string[] = [];

  /** A block type that only exists in these tests, so rules on it never touch the real ones. */
  const quoteType = `quote_${suffix}`;
  const quote: BlockDefinition<{ text: string }> = {
    type: quoteType,
    label: 'Citation',
    dataSchema: z.strictObject({ text: z.string() }),
    initialData: () => ({ text: '' }),
    imageIds: () => [],
  };
  const registryWithQuote = createBlockRegistry([...builtInBlocks, quote]);

  afterAll(async () => {
    await db.delete(layouts).where(inArray(layouts.id, layoutIds));
    await db.delete(layoutBlockTypes).where(like(layoutBlockTypes.blockType, `%_${suffix}`));
    await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
    await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
    await close();
  });

  const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
    role,
    scopeId,
  });
  const person = (name: string, ...assignments: Assignment[]): Actor => ({
    userId: label(name),
    assignments,
  });
  const admin = person('admin', on('admin'));
  const globalEditor = person('editor', on('editor'));
  const viewer = person('viewer');

  async function makeScope(name: string): Promise<string> {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name) })
      .returning({ id: scopes.id });
    scopeIds.push(created!.id);
    return created!.id;
  }

  type BlockSeed = { type?: string; minRole?: Role; data?: unknown };

  /** A layout whose blocks are stored in the order given. */
  async function makeLayout(seeds: BlockSeed[] = [], contentType: ContentType = 'page') {
    const [layout] = await db.insert(layouts).values({ contentType }).returning();
    layoutIds.push(layout!.id);
    const blocks =
      seeds.length === 0
        ? []
        : await db
            .insert(layoutBlocks)
            .values(
              seeds.map((seed, position) => ({
                layoutId: layout!.id,
                type: seed.type ?? 'markdown',
                position,
                minRole: seed.minRole ?? 'public',
                data: seed.data ?? { markdown: `Bloc ${position}` },
              })),
            )
            .returning();
    return { id: layout!.id, version: layout!.version, blocks };
  }

  async function makeImage(minRole: Role, name: string, scopeId: string | null = null) {
    const [image] = await db
      .insert(images)
      .values({
        filename: `${name}-${suffix}.png`,
        altText: `Alt ${name}`,
        mimeType: 'image/png',
        sizeBytes: 1000,
        width: 800,
        height: 600,
        minRole,
        scopeId,
      })
      .returning();
    return image!;
  }

  const nobody: LayoutSubject = { scopeId: null };

  describe('getLayoutForViewer', () => {
    const seeds: BlockSeed[] = [
      { minRole: 'public', data: { markdown: 'Pour tout le monde' } },
      { minRole: 'viewer', data: { markdown: 'Pour les comptes' } },
      { minRole: 'editor', data: { markdown: 'Secret des éditeurs' } },
      { minRole: 'admin', data: { markdown: 'Secret des admins' } },
    ];
    const texts = (blocks: { data: unknown }[] | null) =>
      (blocks ?? []).map((block) => (block.data as { markdown: string }).markdown);

    it('returns every block to an admin, in order', async () => {
      const layout = await makeLayout(seeds);

      const blocks = await getLayoutForViewer(db, storage, admin, layout.id, nobody);

      expect(texts(blocks)).toEqual([
        'Pour tout le monde',
        'Pour les comptes',
        'Secret des éditeurs',
        'Secret des admins',
      ]);
      expect(blocks?.[0]).toEqual({
        id: layout.blocks[0]!.id,
        type: 'markdown',
        data: { markdown: 'Pour tout le monde' },
      });
    });

    it('returns only the public blocks to a visitor', async () => {
      const layout = await makeLayout(seeds);

      const blocks = await getLayoutForViewer(db, storage, null, layout.id, nobody);

      expect(texts(blocks)).toEqual(['Pour tout le monde']);
    });

    it('returns the public and viewer blocks to a signed-in viewer', async () => {
      const layout = await makeLayout(seeds);

      const blocks = await getLayoutForViewer(db, storage, viewer, layout.id, nobody);

      expect(texts(blocks)).toEqual(['Pour tout le monde', 'Pour les comptes']);
    });

    it('never puts the data of a hidden block in the result', async () => {
      const layout = await makeLayout(seeds);

      const result = await getLayoutForViewer(db, storage, viewer, layout.id, nobody);

      const json = JSON.stringify(result);
      expect(json).not.toContain('Secret');
      expect(result).toHaveLength(2);
    });

    it('evaluates the role on the scope of the content', async () => {
      const scopeA = await makeScope('a');
      const scopeB = await makeScope('b');
      const editorA = person('editor-a', on('editor', scopeA));
      const layout = await makeLayout([{ minRole: 'editor' }]);

      const inA = await getLayoutForViewer(db, storage, editorA, layout.id, { scopeId: scopeA });
      const inB = await getLayoutForViewer(db, storage, editorA, layout.id, { scopeId: scopeB });

      expect(inA).toHaveLength(1);
      expect(inB).toHaveLength(0);
    });

    it('never returns a block of a type that is not registered', async () => {
      const layout = await makeLayout([
        { type: 'ghost', data: { anything: 'goes' } },
        { data: { markdown: 'Visible' } },
      ]);

      const blocks = await getLayoutForViewer(db, storage, admin, layout.id, nobody);

      expect(texts(blocks)).toEqual(['Visible']);
      expect(JSON.stringify(blocks)).not.toContain('anything');
    });

    it('leaves out a block whose stored data is not valid', async () => {
      const layout = await makeLayout([
        { data: { markdown: 12 } },
        { data: { markdown: 'Visible' } },
      ]);

      const blocks = await getLayoutForViewer(db, storage, admin, layout.id, nobody);

      expect(texts(blocks)).toEqual(['Visible']);
    });

    it('returns an empty list for a layout with no block, and null for an unknown layout', async () => {
      const empty = await makeLayout();

      expect(await getLayoutForViewer(db, storage, admin, empty.id, nobody)).toEqual([]);
      expect(await getLayoutForViewer(db, storage, admin, randomUUID(), nobody)).toBeNull();
      expect(await getLayoutForViewer(db, storage, admin, 'not-an-id', nobody)).toBeNull();
    });

    describe('a gallery', () => {
      it('resolves its images in the order stored, with the urls of each variant', async () => {
        const first = await makeImage('public', 'first');
        const second = await makeImage('viewer', 'second');
        const layout = await makeLayout([
          { type: 'gallery', data: { imageIds: [second.id, first.id] } },
        ]);

        const [block] = (await getLayoutForViewer(db, storage, viewer, layout.id, nobody)) ?? [];

        expect(block?.type).toBe('gallery');
        expect(block?.data).toEqual({
          images: [
            {
              id: second.id,
              altText: 'Alt second',
              width: 800,
              height: 600,
              urls: {
                '320': `/medias/${second.id}/320`,
                '800': `/medias/${second.id}/800`,
                '1600': `/medias/${second.id}/1600`,
              },
            },
            {
              id: first.id,
              altText: 'Alt first',
              width: 800,
              height: 600,
              urls: {
                '320': `https://memory.invalid/public/images/${first.id}/320.webp`,
                '800': `https://memory.invalid/public/images/${first.id}/800.webp`,
                '1600': `https://memory.invalid/public/images/${first.id}/1600.webp`,
              },
            },
          ],
        });
      });

      it('drops an image the viewer cannot see and keeps the order of the rest', async () => {
        const open = await makeImage('public', 'open');
        const accounts = await makeImage('viewer', 'accounts');
        const editors = await makeImage('editor', 'editors');
        const layout = await makeLayout([
          { type: 'gallery', data: { imageIds: [editors.id, accounts.id, open.id] } },
        ]);
        const idsFor = async (who: Actor | null) => {
          const [block] = (await getLayoutForViewer(db, storage, who, layout.id, nobody)) ?? [];
          return (block?.data as { images: { id: string }[] }).images.map((image) => image.id);
        };

        expect(await idsFor(null)).toEqual([open.id]);
        expect(await idsFor(viewer)).toEqual([accounts.id, open.id]);
        expect(await idsFor(globalEditor)).toEqual([editors.id, accounts.id, open.id]);
      });

      it('drops an image that no longer exists', async () => {
        const open = await makeImage('public', 'present');
        const layout = await makeLayout([
          { type: 'gallery', data: { imageIds: [randomUUID(), open.id] } },
        ]);

        const [block] = (await getLayoutForViewer(db, storage, null, layout.id, nobody)) ?? [];

        expect((block?.data as { images: { id: string }[] }).images.map((i) => i.id)).toEqual([
          open.id,
        ]);
      });

      it('returns an empty list of images for an empty gallery', async () => {
        const layout = await makeLayout([{ type: 'gallery', data: { imageIds: [] } }]);

        const [block] = (await getLayoutForViewer(db, storage, null, layout.id, nobody)) ?? [];

        expect(block?.data).toEqual({ images: [] });
      });

      it('evaluates an image against the scope of the image, not of the layout', async () => {
        const scopeA = await makeScope('img-a');
        const scopeB = await makeScope('img-b');
        const scoped = await makeImage('editor', 'scoped', scopeA);
        const editorB = person('editor-b', on('editor', scopeB));
        const layout = await makeLayout([{ type: 'gallery', data: { imageIds: [scoped.id] } }]);

        const [block] =
          (await getLayoutForViewer(db, storage, editorB, layout.id, { scopeId: scopeB })) ?? [];

        expect(block?.data).toEqual({ images: [] });
      });
    });
  });

  describe('getLayoutForEditing', () => {
    it('returns the version, the content type and the blocks in order', async () => {
      const layout = await makeLayout(
        [{ data: { markdown: 'Un' } }, { type: 'separator', data: {} }],
        'post',
      );

      const editable = await getLayoutForEditing(db, globalEditor, layout.id, nobody);

      expect(editable).toMatchObject({ id: layout.id, contentType: 'post', version: 1 });
      expect(editable?.blocks).toEqual([
        { id: layout.blocks[0]!.id, type: 'markdown', minRole: 'public', data: { markdown: 'Un' } },
        { id: layout.blocks[1]!.id, type: 'separator', minRole: 'public', data: {} },
      ]);
    });

    it('returns a block above the editor rank as a placeholder with no data', async () => {
      const layout = await makeLayout([
        { minRole: 'editor', data: { markdown: 'Pour les éditeurs' } },
        { minRole: 'admin', data: { markdown: 'Secret des admins' } },
      ]);

      const editable = await getLayoutForEditing(db, globalEditor, layout.id, nobody);

      expect(editable?.blocks).toEqual([
        {
          id: layout.blocks[0]!.id,
          type: 'markdown',
          minRole: 'editor',
          data: { markdown: 'Pour les éditeurs' },
        },
        { id: layout.blocks[1]!.id, type: 'markdown', minRole: 'admin', locked: true },
      ]);
      expect(JSON.stringify(editable)).not.toContain('Secret');
    });

    it('returns every block to an admin, except those of a type that is not registered', async () => {
      const layout = await makeLayout([
        { minRole: 'admin', data: { markdown: 'Admin' } },
        { type: 'ghost', minRole: 'public', data: { anything: 'goes' } },
      ]);

      const editable = await getLayoutForEditing(db, admin, layout.id, nobody);

      expect(editable?.blocks[0]).toMatchObject({ data: { markdown: 'Admin' } });
      expect(editable?.blocks[1]).toEqual({
        id: layout.blocks[1]!.id,
        type: 'ghost',
        minRole: 'public',
        locked: true,
      });
      expect(JSON.stringify(editable)).not.toContain('anything');
    });

    it('locks by the role on the scope of the content', async () => {
      const scopeA = await makeScope('lock-a');
      const scopeB = await makeScope('lock-b');
      const editorA = person('lock-editor-a', on('editor', scopeA));
      const layout = await makeLayout([{ minRole: 'editor' }]);

      const inA = await getLayoutForEditing(db, editorA, layout.id, { scopeId: scopeA });
      const inB = await getLayoutForEditing(db, editorA, layout.id, { scopeId: scopeB });

      expect(inA?.blocks[0]).not.toHaveProperty('locked');
      expect(inB?.blocks[0]).toHaveProperty('locked', true);
    });

    it('returns null for an unknown layout and for an id that is not an id', async () => {
      expect(await getLayoutForEditing(db, admin, randomUUID(), nobody)).toBeNull();
      expect(await getLayoutForEditing(db, admin, 'not-an-id', nobody)).toBeNull();
    });

    describe('allowedTypes', () => {
      it('lists the built-in types enabled by the migrations, in registry order', async () => {
        const page = await makeLayout([], 'page');
        const post = await makeLayout([], 'post');

        expect(
          (await getLayoutForEditing(db, globalEditor, page.id, nobody))?.allowedTypes,
        ).toEqual(blockRegistry.types());
        expect(
          (await getLayoutForEditing(db, globalEditor, post.id, nobody))?.allowedTypes,
        ).toEqual(blockRegistry.types());
      });

      it('lists nothing for someone who cannot edit the layout', async () => {
        const layout = await makeLayout();

        expect((await getLayoutForEditing(db, viewer, layout.id, nobody))?.allowedTypes).toEqual(
          [],
        );
      });

      it('limits a type to the scope of its rule', async () => {
        const scopeA = await makeScope('rule-a');
        const scopeB = await makeScope('rule-b');
        await db
          .insert(layoutBlockTypes)
          .values({ contentType: 'page', blockType: quoteType, scopeId: scopeA });
        const layout = await makeLayout();
        const typesIn = async (scopeId: string | null) =>
          (await getLayoutForEditing(db, globalEditor, layout.id, { scopeId }, registryWithQuote))
            ?.allowedTypes;

        expect(await typesIn(scopeA)).toContain(quoteType);
        expect(await typesIn(scopeB)).not.toContain(quoteType);
        expect(await typesIn(null)).not.toContain(quoteType);
      });

      it('limits a type to the role of its rule', async () => {
        await db
          .insert(layoutBlockTypes)
          .values({ contentType: 'page', blockType: quoteType, minRoleToAdd: 'manager' });
        const layout = await makeLayout();
        const manager = person('rule-manager', on('manager'));
        const typesFor = async (who: Actor) =>
          (await getLayoutForEditing(db, who, layout.id, nobody, registryWithQuote))?.allowedTypes;

        expect(await typesFor(manager)).toContain(quoteType);
        expect(await typesFor(globalEditor)).not.toContain(quoteType);
      });

      it('only uses the rules of the content type of the layout', async () => {
        await db.insert(layoutBlockTypes).values({ contentType: 'post', blockType: quoteType });
        const page = await makeLayout([], 'page');
        const post = await makeLayout([], 'post');
        const typesOf = async (id: string) =>
          (await getLayoutForEditing(db, globalEditor, id, nobody, registryWithQuote))
            ?.allowedTypes;

        expect(await typesOf(post.id)).toContain(quoteType);
        expect(await typesOf(page.id)).not.toContain(quoteType);
      });

      it('ignores a rule for a type that is not registered', async () => {
        const ghostType = `ghost_${suffix}`;
        await db.insert(layoutBlockTypes).values({ contentType: 'page', blockType: ghostType });
        const layout = await makeLayout();

        const editable = await getLayoutForEditing(db, globalEditor, layout.id, nobody);

        expect(editable?.allowedTypes).not.toContain(ghostType);
      });
    });
  });

  describe('LayoutError', () => {
    it('carries a stable code and the reason of a refusal', () => {
      const error = new LayoutError('forbidden', 'above_own_rank');

      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe('forbidden');
      expect(error.reason).toBe('above_own_rank');
      expect(new LayoutError('conflict').reason).toBeUndefined();
    });
  });
});
