import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { asc, eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Actor, Assignment, Role } from '../access/types';
import { createMemoryStorage } from '../media/memory-storage.server';
import { emptyPlayDocument } from '../plays/document';
import { cleanUpAfterTests } from '../test-cleanup';
import { builtInBlocks } from './blocks';
import { MAX_BLOCKS, MAX_MARKDOWN_LENGTH } from './constants';
import { LayoutError } from './errors';
import {
  createBlockTypeRule,
  createLayout,
  deleteBlockTypeRule,
  deleteLayout,
  saveLayout,
} from './mutations.server';
import { getLayoutForEditing, getLayoutForViewer, listBlockTypeRules } from './queries.server';
import { type BlockDefinition, blockRegistry, createBlockRegistry } from './registry';
import type { ContentType, LayoutSubject, SaveBlock } from './types';

const {
  layouts,
  layoutBlocks,
  layoutBlockImages,
  layoutBlockTypes,
  images,
  imageScopes,
  plays,
  playScopes,
  scopes,
  user,
} = schema;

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
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        await db.delete(layouts).where(inArray(layouts.id, layoutIds));
        await db.delete(layoutBlockTypes).where(like(layoutBlockTypes.blockType, `%_${suffix}`));
        await db.delete(plays).where(like(plays.title, `%-${suffix}`));
        await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
      });
    } finally {
      await close();
    }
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
      .values({ name: label(name), label: `Libellé ${label(name)}` })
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

  async function makeImage(minRole: Role, name: string, ...imageScopeIds: string[]) {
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
      })
      .returning();
    if (imageScopeIds.length > 0) {
      await db
        .insert(imageScopes)
        .values(imageScopeIds.map((scopeId) => ({ imageId: image!.id, scopeId })));
    }
    return image!;
  }

  async function makePlay(
    name: string,
    extra: Partial<typeof plays.$inferInsert> & { scopeIds?: string[] } = {},
  ): Promise<{ id: string; title: string }> {
    const { scopeIds: playScopeIds = [], ...playFields } = extra;
    const title = label(name);
    const [created] = await db
      .insert(plays)
      .values({
        title,
        court: 'fiba',
        extent: 'full',
        publicationStatus: 'published',
        minRole: 'public',
        data: { ...emptyPlayDocument('fiba'), name: title },
        ...playFields,
      })
      .returning({ id: plays.id, title: plays.title });
    if (playScopeIds.length > 0) {
      await db
        .insert(playScopes)
        .values(playScopeIds.map((scopeId) => ({ playId: created!.id, scopeId })));
    }
    return created!;
  }

  const nobody: LayoutSubject = { scopeIds: [] };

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

      const inA = await getLayoutForViewer(db, storage, editorA, layout.id, { scopeIds: [scopeA] });
      const inB = await getLayoutForViewer(db, storage, editorA, layout.id, { scopeIds: [scopeB] });

      expect(inA).toHaveLength(1);
      expect(inB).toHaveLength(0);
    });

    it('evaluates the role on any one of the scopes of the content', async () => {
      const scopeA = await makeScope('any-a');
      const scopeB = await makeScope('any-b');
      const scopeC = await makeScope('any-c');
      const editorB = person('editor-any-b', on('editor', scopeB));
      const layout = await makeLayout([{ minRole: 'editor' }]);

      const both = await getLayoutForViewer(db, storage, editorB, layout.id, {
        scopeIds: [scopeA, scopeB],
      });
      const other = await getLayoutForViewer(db, storage, editorB, layout.id, {
        scopeIds: [scopeA, scopeC],
      });

      expect(both).toHaveLength(1);
      expect(other).toHaveLength(0);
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
          (await getLayoutForViewer(db, storage, editorB, layout.id, { scopeIds: [scopeB] })) ?? [];

        expect(block?.data).toEqual({ images: [] });
      });
    });

    describe('a play', () => {
      const playOf = async (playId: string | null, as: Actor | null, subject = nobody) => {
        const layout = await makeLayout([{ type: 'play', data: { playId } }]);
        const [block] = (await getLayoutForViewer(db, storage, as, layout.id, subject)) ?? [];
        return block;
      };

      it('resolves a published play for a visitor, with its title and document', async () => {
        const play = await makePlay('published');

        const block = await playOf(play.id, null);

        expect(block?.type).toBe('play');
        expect(block?.data).toMatchObject({ play: { id: play.id, title: play.title } });
        const { document } = (block?.data as { play: { document: { court: string } } }).play;
        expect(document.court).toBe('fiba');
      });

      it('resolves to no play when none is picked', async () => {
        expect((await playOf(null, admin))?.data).toEqual({ play: null });
      });

      it('resolves to no play when it was deleted', async () => {
        expect((await playOf(randomUUID(), admin))?.data).toEqual({ play: null });
      });

      it('hides a draft and a withdrawn play, even from an admin', async () => {
        const draft = await makePlay('draft', { publicationStatus: 'draft' });
        const withdrawn = await makePlay('withdrawn', { publicationStatus: 'withdrawn' });

        expect((await playOf(draft.id, admin))?.data).toEqual({ play: null });
        expect((await playOf(withdrawn.id, admin))?.data).toEqual({ play: null });
      });

      it('shows a play restricted to accounts to a signed-in viewer, not to a visitor', async () => {
        const play = await makePlay('members', { minRole: 'viewer' });

        expect((await playOf(play.id, null))?.data).toEqual({ play: null });
        expect(await playOf(play.id, viewer)).toMatchObject({ data: { play: { id: play.id } } });
      });

      it('evaluates a play against its own scope, not the scope of the layout', async () => {
        const scopeA = await makeScope('play-a');
        const scopeB = await makeScope('play-b');
        const play = await makePlay('scoped', { scopeIds: [scopeA], minRole: 'editor' });
        const editorB = person('play-editor-b', on('editor', scopeB));
        const editorA = person('play-editor-a', on('editor', scopeA));

        expect((await playOf(play.id, editorB, { scopeIds: [scopeB] }))?.data).toEqual({
          play: null,
        });
        expect(await playOf(play.id, editorA, { scopeIds: [scopeB] })).toMatchObject({
          data: { play: { id: play.id } },
        });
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

      const inA = await getLayoutForEditing(db, editorA, layout.id, { scopeIds: [scopeA] });
      const inB = await getLayoutForEditing(db, editorA, layout.id, { scopeIds: [scopeB] });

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
          (
            await getLayoutForEditing(
              db,
              globalEditor,
              layout.id,
              { scopeIds: scopeId === null ? [] : [scopeId] },
              registryWithQuote,
            )
          )?.allowedTypes;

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

  // --- Mutations ---------------------------------------------------------------------------

  /** Creates the account too: a layout keeps a reference to the person who created it. */
  async function persisted(actor: Actor): Promise<Actor> {
    await db.insert(user).values({
      id: actor.userId,
      name: actor.userId,
      email: `${actor.userId}@hoopers-club.local`,
    });
    return actor;
  }

  const markdown = (id: string, text: string, minRole: Role = 'public'): SaveBlock => ({
    id,
    type: 'markdown',
    minRole,
    data: { markdown: text },
  });
  const locked = (id: string): SaveBlock => ({ id, locked: true });

  const storedBlocks = (layoutId: string) =>
    db
      .select()
      .from(layoutBlocks)
      .where(eq(layoutBlocks.layoutId, layoutId))
      .orderBy(asc(layoutBlocks.position));
  const storedVersion = async (layoutId: string) =>
    (await db.select().from(layouts).where(eq(layouts.id, layoutId)))[0]!.version;
  const linksOf = async (blockId: string) =>
    (
      await db
        .select({ imageId: layoutBlockImages.imageId })
        .from(layoutBlockImages)
        .where(eq(layoutBlockImages.blockId, blockId))
    )
      .map((link) => link.imageId)
      .sort();

  async function layoutErrorOf(attempt: Promise<unknown>): Promise<LayoutError> {
    try {
      await attempt;
    } catch (error) {
      if (error instanceof LayoutError) return error;
      throw error;
    }
    throw new Error('The call worked, but it should have been refused');
  }
  const refusedWith = async (attempt: Promise<unknown>, code: string, reason?: string) => {
    const error = await layoutErrorOf(attempt);
    expect(error.code).toBe(code);
    if (reason !== undefined) expect(error.reason).toBe(reason);
  };

  let quoteCount = 0;
  /** A block type of its own, so the rules a test adds for it never reach another test. */
  function freshQuote() {
    const type = `quote${++quoteCount}_${suffix}`;
    const definition: BlockDefinition<{ text: string }> = { ...quote, type };
    return { type, registry: createBlockRegistry([...builtInBlocks, definition]) };
  }
  const quoteBlock = (id: string, type: string, text = 'Citation'): SaveBlock => ({
    id,
    type,
    minRole: 'public',
    data: { text },
  });

  describe('createLayout', () => {
    it('creates an empty layout at version 1 and records who created it', async () => {
      const author = await persisted(person('author', on('editor')));

      const created = await createLayout(db, author, nobody, 'post');
      layoutIds.push(created.id);

      expect(created).toMatchObject({ contentType: 'post', version: 1, blocks: [] });
      expect(created.allowedTypes).toEqual(blockRegistry.types());
      const [row] = await db.select().from(layouts).where(eq(layouts.id, created.id));
      expect(row?.createdBy).toBe(author.userId);
    });

    it('is refused to someone who cannot edit the content', async () => {
      const scopeA = await makeScope('create-a');
      const scoped = await persisted(person('create-scoped', on('editor', scopeA)));

      await refusedWith(createLayout(db, viewer, nobody, 'page'), 'forbidden', 'insufficient_role');
      await refusedWith(createLayout(db, scoped, nobody, 'page'), 'forbidden', 'out_of_scope');
      expect(
        await createLayout(db, scoped, { scopeIds: [scopeA] }, 'page').then(trackLayout),
      ).toBeTruthy();
    });

    it('refuses a content type that does not exist', async () => {
      await refusedWith(
        createLayout(db, admin, nobody, 'menu' as ContentType),
        'invalid_block_data',
      );
    });
  });

  /** Remembers a layout created through the module, so it is deleted with the others. */
  function trackLayout<T extends { id: string }>(layout: T): T {
    layoutIds.push(layout.id);
    return layout;
  }

  describe('saveLayout', () => {
    it('adds, edits, reorders and removes blocks and returns the new version', async () => {
      const layout = await makeLayout([
        { data: { markdown: 'Un' } },
        { data: { markdown: 'Deux' } },
        { data: { markdown: 'Trois' } },
      ]);
      const [one, two, three] = layout.blocks;
      const added = randomUUID();

      const saved = await saveLayout(db, globalEditor, layout.id, nobody, {
        expectedVersion: 1,
        blocks: [
          markdown(three!.id, 'Trois'),
          markdown(added, 'Quatre', 'viewer'),
          markdown(one!.id, 'Un modifié'),
        ],
      });

      expect(saved.version).toBe(2);
      expect(saved.blocks.map((block) => block.id)).toEqual([three!.id, added, one!.id]);
      const rows = await storedBlocks(layout.id);
      expect(rows.map((row) => [row.id, row.position, row.minRole, row.data])).toEqual([
        [three!.id, 0, 'public', { markdown: 'Trois' }],
        [added, 1, 'viewer', { markdown: 'Quatre' }],
        [one!.id, 2, 'public', { markdown: 'Un modifié' }],
      ]);
      expect(rows.some((row) => row.id === two!.id)).toBe(false);
      expect(await storedVersion(layout.id)).toBe(2);
    });

    it('saves a layout with no block at all', async () => {
      const layout = await makeLayout([{}]);

      const saved = await saveLayout(db, globalEditor, layout.id, nobody, {
        expectedVersion: 1,
        blocks: [],
      });

      expect(saved.blocks).toEqual([]);
      expect(await storedBlocks(layout.id)).toEqual([]);
    });

    it('moves the updated date only for what changed', async () => {
      const layout = await makeLayout([
        { data: { markdown: 'Un' } },
        { data: { markdown: 'Deux' } },
      ]);
      const [one, two] = layout.blocks;
      const before = new Map((await storedBlocks(layout.id)).map((row) => [row.id, row.updatedAt]));

      await saveLayout(db, globalEditor, layout.id, nobody, {
        expectedVersion: 1,
        blocks: [markdown(one!.id, 'Un'), markdown(two!.id, 'Deux modifié')],
      });

      const after = new Map((await storedBlocks(layout.id)).map((row) => [row.id, row.updatedAt]));
      expect(after.get(one!.id)).toEqual(before.get(one!.id));
      expect(after.get(two!.id)!.getTime()).toBeGreaterThan(before.get(two!.id)!.getTime());
    });

    it('refuses a second save made from the old version and changes nothing', async () => {
      const layout = await makeLayout([{ data: { markdown: 'Un' } }]);
      const [one] = layout.blocks;
      await saveLayout(db, globalEditor, layout.id, nobody, {
        expectedVersion: 1,
        blocks: [markdown(one!.id, 'Première version')],
      });

      await refusedWith(
        saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [markdown(one!.id, 'Seconde version'), markdown(randomUUID(), 'Ajout')],
        }),
        'conflict',
      );

      expect(await storedVersion(layout.id)).toBe(2);
      expect((await storedBlocks(layout.id)).map((row) => row.data)).toEqual([
        { markdown: 'Première version' },
      ]);
    });

    it('lets one of two simultaneous saves win and refuses the other', async () => {
      const layout = await makeLayout([{ data: { markdown: 'Un' } }]);
      const [one] = layout.blocks;
      const save = (text: string) =>
        saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [markdown(one!.id, text)],
        });

      const results = await Promise.allSettled([save('A'), save('B')]);

      const failures = results.filter((result) => result.status === 'rejected');
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect((failures[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'conflict' });
      expect(await storedVersion(layout.id)).toBe(2);
    });

    it('is refused with not_found for an unknown layout and for an id that is not an id', async () => {
      const input = { expectedVersion: 1, blocks: [] };

      await refusedWith(saveLayout(db, admin, randomUUID(), nobody, input), 'not_found');
      await refusedWith(saveLayout(db, admin, 'not-an-id', nobody, input), 'not_found');
    });

    describe('a block above the rank of the editor', () => {
      async function withAdminBlock() {
        const layout = await makeLayout([
          { data: { markdown: 'Public' } },
          { minRole: 'admin', data: { markdown: 'Secret des admins' } },
          { data: { markdown: 'Autre' } },
        ]);
        return { layout, ids: layout.blocks.map((block) => block.id) };
      }

      it('keeps its data and role whatever order it is sent in', async () => {
        const { layout, ids } = await withAdminBlock();

        const saved = await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [
            locked(ids[1]!),
            markdown(ids[2]!, 'Autre modifié'),
            markdown(ids[0]!, 'Public'),
          ],
        });

        expect(saved.blocks.map((block) => block.id)).toEqual([ids[1], ids[2], ids[0]]);
        const rows = await storedBlocks(layout.id);
        const secret = rows.find((row) => row.id === ids[1]);
        expect(secret).toMatchObject({
          minRole: 'admin',
          position: 0,
          data: { markdown: 'Secret des admins' },
        });
        expect(JSON.stringify(saved)).not.toContain('Secret');
      });

      it('cannot be left out', async () => {
        const { layout, ids } = await withAdminBlock();

        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(ids[0]!, 'Public'), markdown(ids[2]!, 'Autre')],
          }),
          'locked_block',
        );

        expect(await storedBlocks(layout.id)).toHaveLength(3);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('cannot be rewritten by sending it with content', async () => {
        const { layout, ids } = await withAdminBlock();

        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [
              markdown(ids[0]!, 'Public'),
              markdown(ids[1]!, 'Écrasé', 'public'),
              markdown(ids[2]!, 'Autre'),
            ],
          }),
          'locked_block',
        );

        const secret = (await storedBlocks(layout.id)).find((row) => row.id === ids[1]);
        expect(secret?.data).toEqual({ markdown: 'Secret des admins' });
      });

      it('cannot be claimed for a block that the editor may see', async () => {
        const { layout, ids } = await withAdminBlock();

        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [locked(ids[0]!), locked(ids[1]!), markdown(ids[2]!, 'Autre')],
          }),
          'locked_block',
        );
        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [
              markdown(ids[0]!, 'Public'),
              locked(ids[1]!),
              markdown(ids[2]!, 'Autre'),
              locked(randomUUID()),
            ],
          }),
          'locked_block',
        );

        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('is edited normally by an admin', async () => {
        const { layout, ids } = await withAdminBlock();

        await saveLayout(db, admin, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [markdown(ids[1]!, 'Modifié par un admin', 'admin')],
        });

        expect((await storedBlocks(layout.id)).map((row) => row.data)).toEqual([
          { markdown: 'Modifié par un admin' },
        ]);
      });

      it('also protects a block of a type that is not registered', async () => {
        const layout = await makeLayout([
          { type: 'ghost', data: { anything: 'goes' } },
          { data: { markdown: 'Visible' } },
        ]);
        const [ghost, visible] = layout.blocks;

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(visible!.id, 'Visible')],
          }),
          'locked_block',
        );
        await saveLayout(db, admin, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [markdown(visible!.id, 'Visible'), locked(ghost!.id)],
        });

        expect((await storedBlocks(layout.id)).find((row) => row.id === ghost!.id)?.data).toEqual({
          anything: 'goes',
        });
      });
    });

    describe('the rank of the person who saves', () => {
      it('refuses an editor a block restricted to manager, and nothing is written', async () => {
        const layout = await makeLayout([{ data: { markdown: 'Un' } }]);
        const [one] = layout.blocks;

        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(one!.id, 'Un'), markdown(randomUUID(), 'Nouveau', 'manager')],
          }),
          'forbidden',
          'above_own_rank',
        );

        expect(await storedBlocks(layout.id)).toHaveLength(1);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('refuses a viewer, and a scoped editor on content of another scope', async () => {
        const scopeA = await makeScope('save-a');
        const scopeB = await makeScope('save-b');
        const editorA = person('save-editor-a', on('editor', scopeA));
        const layout = await makeLayout([{ data: { markdown: 'Un' } }]);
        const input = { expectedVersion: 1, blocks: [] };

        await refusedWith(
          saveLayout(db, viewer, layout.id, nobody, input),
          'forbidden',
          'insufficient_role',
        );
        await refusedWith(
          saveLayout(db, editorA, layout.id, { scopeIds: [scopeB] }, input),
          'forbidden',
          'out_of_scope',
        );

        expect(await storedBlocks(layout.id)).toHaveLength(1);
        expect(await storedVersion(layout.id)).toBe(1);
      });
    });

    describe('the block types', () => {
      it('refuses a new block of a type that no rule allows', async () => {
        const { type, registry } = freshQuote();
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(
            db,
            globalEditor,
            layout.id,
            nobody,
            { expectedVersion: 1, blocks: [quoteBlock(randomUUID(), type)] },
            registry,
          ),
          'block_type_disabled',
        );
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('refuses a type whose rule is limited to another scope or needs a higher role', async () => {
        const scopeA = await makeScope('type-a');
        const scopeB = await makeScope('type-b');
        const scopedType = freshQuote();
        const roleType = freshQuote();
        await db
          .insert(layoutBlockTypes)
          .values({ contentType: 'page', blockType: scopedType.type, scopeId: scopeA });
        await db
          .insert(layoutBlockTypes)
          .values({ contentType: 'page', blockType: roleType.type, minRoleToAdd: 'manager' });
        const layout = await makeLayout();
        const save = (
          blockType: string,
          registry: typeof scopedType.registry,
          scopeId: string | null,
        ) =>
          saveLayout(
            db,
            globalEditor,
            layout.id,
            { scopeIds: scopeId === null ? [] : [scopeId] },
            { expectedVersion: 1, blocks: [quoteBlock(randomUUID(), blockType)] },
            registry,
          );

        await refusedWith(
          save(scopedType.type, scopedType.registry, scopeB),
          'block_type_disabled',
        );
        await refusedWith(save(roleType.type, roleType.registry, null), 'block_type_disabled');
        await save(scopedType.type, scopedType.registry, scopeA);

        expect(await storedVersion(layout.id)).toBe(2);
      });

      it('saves a block that already exists even when its type is no longer allowed', async () => {
        const { type, registry } = freshQuote();
        const layout = await makeLayout([{ type, data: { text: 'Avant' } }]);
        const [existing] = layout.blocks;

        await saveLayout(
          db,
          globalEditor,
          layout.id,
          nobody,
          { expectedVersion: 1, blocks: [quoteBlock(existing!.id, type, 'Après')] },
          registry,
        );

        expect((await storedBlocks(layout.id)).map((row) => row.data)).toEqual([{ text: 'Après' }]);
      });

      it('refuses a type that is not registered at all', async () => {
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [{ id: randomUUID(), type: 'ghost', minRole: 'public', data: {} }],
          }),
          'unknown_block_type',
        );
      });
    });

    describe('the blocks themselves', () => {
      it('refuses 51 blocks and accepts 50', async () => {
        const layout = await makeLayout();
        const many = (count: number) =>
          Array.from({ length: count }, (_, index) => markdown(randomUUID(), `Bloc ${index}`));

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: many(MAX_BLOCKS + 1),
          }),
          'too_many_blocks',
        );
        expect(await storedBlocks(layout.id)).toHaveLength(0);

        await saveLayout(db, admin, layout.id, nobody, {
          expectedVersion: 1,
          blocks: many(MAX_BLOCKS),
        });
        expect(await storedBlocks(layout.id)).toHaveLength(MAX_BLOCKS);
      });

      it('refuses the same block id twice', async () => {
        const layout = await makeLayout();
        const id = randomUUID();

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(id, 'A'), markdown(id, 'B')],
          }),
          'duplicate_block_id',
        );
        expect(await storedBlocks(layout.id)).toHaveLength(0);
      });

      it('refuses the id of a block of another layout and leaves that block alone', async () => {
        const other = await makeLayout([{ data: { markdown: 'Autre mise en page' } }]);
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(other.blocks[0]!.id, 'Volé')],
          }),
          'duplicate_block_id',
        );

        expect((await storedBlocks(other.id)).map((row) => row.data)).toEqual([
          { markdown: 'Autre mise en page' },
        ]);
        expect(await storedBlocks(layout.id)).toHaveLength(0);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('refuses invalid data and writes nothing', async () => {
        const layout = await makeLayout([{ data: { markdown: 'Un' } }]);
        const [one] = layout.blocks;

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [
              markdown(one!.id, 'Modifié'),
              markdown(randomUUID(), 'a'.repeat(MAX_MARKDOWN_LENGTH + 1)),
            ],
          }),
          'invalid_block_data',
        );

        expect((await storedBlocks(layout.id)).map((row) => row.data)).toEqual([
          { markdown: 'Un' },
        ]);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('refuses a block id that is not an id, and a role that does not exist', async () => {
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown('not-an-id', 'A')],
          }),
          'invalid_block_data',
        );
        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(randomUUID(), 'A', 'owner' as Role)],
          }),
          'invalid_block_data',
        );
      });
    });

    describe('the images of a gallery', () => {
      const gallery = (id: string, imageIds: string[], minRole: Role = 'public'): SaveBlock => ({
        id,
        type: 'gallery',
        minRole,
        data: { imageIds },
      });

      it('refuses an image that does not exist, one the editor cannot view and one too restricted for the block', async () => {
        const scopeA = await makeScope('gallery-a');
        const scopeB = await makeScope('gallery-b');
        const editorB = person('gallery-editor-b', on('editor', scopeB));
        const hidden = await makeImage('editor', 'gallery-hidden', scopeA);
        const manager = await makeImage('manager', 'gallery-manager');
        const accounts = await makeImage('viewer', 'gallery-viewer');
        const layout = await makeLayout();
        const save = (block: SaveBlock) =>
          saveLayout(
            db,
            editorB,
            layout.id,
            { scopeIds: [scopeB] },
            { expectedVersion: 1, blocks: [block] },
          );

        await refusedWith(save(gallery(randomUUID(), [randomUUID()])), 'image_not_allowed');
        // Fits the block, but the editor holds no role on the scope of the image.
        await refusedWith(save(gallery(randomUUID(), [hidden.id], 'editor')), 'image_not_allowed');
        // Needs a higher role than the editor holds.
        await refusedWith(save(gallery(randomUUID(), [manager.id], 'editor')), 'image_not_allowed');
        await refusedWith(
          save(gallery(randomUUID(), [accounts.id], 'public')),
          'image_not_allowed',
        );

        expect(await storedBlocks(layout.id)).toHaveLength(0);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('accepts an image that fits, and leaves the links of other blocks alone when a save fails', async () => {
        const open = await makeImage('public', 'gallery-open');
        const accounts = await makeImage('viewer', 'gallery-accounts');
        const layout = await makeLayout([{ type: 'gallery', data: { imageIds: [open.id] } }]);
        const [existing] = layout.blocks;
        await db.insert(layoutBlockImages).values({ blockId: existing!.id, imageId: open.id });

        await refusedWith(
          saveLayout(db, globalEditor, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [gallery(existing!.id, [open.id]), gallery(randomUUID(), [randomUUID()])],
          }),
          'image_not_allowed',
        );
        expect(await linksOf(existing!.id)).toEqual([open.id]);

        await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [
            gallery(existing!.id, [open.id], 'viewer'),
            gallery(randomUUID(), [accounts.id], 'viewer'),
          ],
        });
        expect(await storedVersion(layout.id)).toBe(2);
      });

      it('refuses an image that shares no scope with the content, and nothing is written', async () => {
        const scopeA = await makeScope('fit-a');
        const scopeB = await makeScope('fit-b');
        const other = await makeImage('public', 'fit-other', scopeB);
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(
            db,
            admin,
            layout.id,
            { scopeIds: [scopeA] },
            {
              expectedVersion: 1,
              blocks: [gallery(randomUUID(), [other.id])],
            },
          ),
          'image_out_of_scope',
        );

        expect(await storedBlocks(layout.id)).toHaveLength(0);
        expect(await storedVersion(layout.id)).toBe(1);
      });

      it('accepts an image that shares one of the scopes of the content, and an image with no scope', async () => {
        const scopeA = await makeScope('share-a');
        const scopeB = await makeScope('share-b');
        const scopeC = await makeScope('share-c');
        const shared = await makeImage('public', 'share-shared', scopeB, scopeC);
        const unscoped = await makeImage('public', 'share-unscoped');
        const layout = await makeLayout();

        await saveLayout(
          db,
          admin,
          layout.id,
          { scopeIds: [scopeA, scopeB] },
          {
            expectedVersion: 1,
            blocks: [gallery(randomUUID(), [shared.id, unscoped.id])],
          },
        );

        expect(await storedBlocks(layout.id)).toHaveLength(1);
        expect(await storedVersion(layout.id)).toBe(2);
      });

      it('refuses an image with a scope on a content with no scope, and accepts one with none', async () => {
        const scopeA = await makeScope('none-a');
        const scoped = await makeImage('public', 'none-scoped', scopeA);
        const unscoped = await makeImage('public', 'none-unscoped');
        const layout = await makeLayout();

        await refusedWith(
          saveLayout(db, admin, layout.id, nobody, {
            expectedVersion: 1,
            blocks: [gallery(randomUUID(), [scoped.id])],
          }),
          'image_out_of_scope',
        );
        await saveLayout(db, admin, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [gallery(randomUUID(), [unscoped.id])],
        });

        expect(await storedVersion(layout.id)).toBe(2);
      });

      it('replaces the links of a gallery when its images change, and removes them with the block', async () => {
        const first = await makeImage('public', 'link-first');
        const second = await makeImage('public', 'link-second');
        const third = await makeImage('public', 'link-third');
        const layout = await makeLayout();
        const blockId = randomUUID();
        const otherId = randomUUID();
        await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [gallery(blockId, [first.id, second.id]), gallery(otherId, [third.id])],
        });
        expect(await linksOf(blockId)).toEqual([first.id, second.id].sort());

        await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 2,
          blocks: [gallery(blockId, [second.id, third.id]), gallery(otherId, [third.id])],
        });
        expect(await linksOf(blockId)).toEqual([second.id, third.id].sort());
        expect(await linksOf(otherId)).toEqual([third.id]);

        await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 3,
          blocks: [gallery(otherId, [third.id])],
        });
        expect(await linksOf(blockId)).toEqual([]);
        expect(await linksOf(otherId)).toEqual([third.id]);
      });

      it('keeps an image from being deleted while a saved block uses it', async () => {
        const used = await makeImage('public', 'link-used');
        const layout = await makeLayout();
        await saveLayout(db, globalEditor, layout.id, nobody, {
          expectedVersion: 1,
          blocks: [gallery(randomUUID(), [used.id])],
        });

        await expect(db.delete(images).where(eq(images.id, used.id))).rejects.toThrow();
      });
    });

    describe('inside a transaction', () => {
      it('commits and rolls back with the transaction of its caller', async () => {
        const author = await persisted(person('tx-author', on('editor')));
        const rollback = new Error('rollback');
        let rolledBack: string | undefined;

        await expect(
          db.transaction(async (tx) => {
            const created = await createLayout(tx, author, nobody, 'page');
            rolledBack = created.id;
            await saveLayout(tx, author, created.id, nobody, {
              expectedVersion: 1,
              blocks: [markdown(randomUUID(), 'Perdu')],
            });
            throw rollback;
          }),
        ).rejects.toBe(rollback);
        expect(await db.select().from(layouts).where(eq(layouts.id, rolledBack!))).toEqual([]);

        const committed = await db.transaction(async (tx) => {
          const created = await createLayout(tx, author, nobody, 'page');
          await saveLayout(tx, author, created.id, nobody, {
            expectedVersion: 1,
            blocks: [markdown(randomUUID(), 'Gardé')],
          });
          return created.id;
        });
        layoutIds.push(committed);
        expect((await storedBlocks(committed)).map((row) => row.data)).toEqual([
          { markdown: 'Gardé' },
        ]);
        expect(await storedVersion(committed)).toBe(2);
      });
    });
  });

  describe('deleteLayout', () => {
    it('deletes the layout, its blocks and their image links, and keeps the images', async () => {
      const image = await makeImage('public', 'delete-image');
      const layout = await makeLayout();
      const blockId = randomUUID();
      await saveLayout(db, globalEditor, layout.id, nobody, {
        expectedVersion: 1,
        blocks: [
          { id: blockId, type: 'gallery', minRole: 'public', data: { imageIds: [image.id] } },
        ],
      });

      await deleteLayout(db, globalEditor, layout.id, nobody);

      expect(await db.select().from(layouts).where(eq(layouts.id, layout.id))).toEqual([]);
      expect(await storedBlocks(layout.id)).toEqual([]);
      expect(await linksOf(blockId)).toEqual([]);
      expect(await db.select().from(images).where(eq(images.id, image.id))).toHaveLength(1);
    });

    it('is refused to someone who cannot edit the content, and for an unknown layout', async () => {
      const layout = await makeLayout([{}]);

      await refusedWith(
        deleteLayout(db, viewer, layout.id, nobody),
        'forbidden',
        'insufficient_role',
      );
      await refusedWith(deleteLayout(db, admin, randomUUID(), nobody), 'not_found');
      await refusedWith(deleteLayout(db, admin, 'not-an-id', nobody), 'not_found');
      expect(await storedBlocks(layout.id)).toHaveLength(1);
    });
  });

  describe('block type rules', () => {
    it('lets an admin list, add and delete rules', async () => {
      const { type, registry } = freshQuote();
      const scopeId = await makeScope('brule-list');
      await createBlockTypeRule(
        db,
        admin,
        { contentType: 'page', blockType: type, scopeId: null, minRoleToAdd: null },
        registry,
      );
      const scoped = await createBlockTypeRule(
        db,
        admin,
        { contentType: 'post', blockType: type, scopeId, minRoleToAdd: 'manager' },
        registry,
      );

      const rules = (await listBlockTypeRules(db, admin, registry)).filter(
        (rule) => rule.blockType === type,
      );
      expect(rules).toMatchObject([
        {
          contentType: 'page',
          scopeId: null,
          scopeLabel: null,
          minRoleToAdd: null,
          label: 'Citation',
          registered: true,
        },
        {
          contentType: 'post',
          scopeId,
          scopeLabel: `Libellé ${label('brule-list')}`,
          minRoleToAdd: 'manager',
        },
      ]);

      await deleteBlockTypeRule(db, admin, scoped.id);
      expect(
        (await listBlockTypeRules(db, admin, registry)).filter((rule) => rule.blockType === type),
      ).toHaveLength(1);
      await refusedWith(deleteBlockTypeRule(db, admin, scoped.id), 'not_found');
      await refusedWith(deleteBlockTypeRule(db, admin, 'not-an-id'), 'not_found');
    });

    it('lists the built-in rules and marks a type that is no longer registered', async () => {
      const ghost = `ghost_rule_${suffix}`;
      await db.insert(layoutBlockTypes).values({ contentType: 'page', blockType: ghost });

      const rules = await listBlockTypeRules(db, admin);

      expect(rules.filter((rule) => rule.blockType === 'markdown')).toMatchObject([
        { contentType: 'page', scopeId: null, minRoleToAdd: null, label: 'Texte' },
        { contentType: 'post', scopeId: null, minRoleToAdd: null },
      ]);
      expect(rules.find((rule) => rule.blockType === ghost)).toMatchObject({
        registered: false,
        label: ghost,
      });
    });

    it('is refused to everyone but a global admin', async () => {
      const { type, registry } = freshQuote();
      const input = {
        contentType: 'page' as const,
        blockType: type,
        scopeId: null,
        minRoleToAdd: null,
      };
      const manager = person('rule-manager', on('manager'));
      const rule = await createBlockTypeRule(db, admin, input, registry);

      for (const actor of [manager, globalEditor, viewer]) {
        await refusedWith(listBlockTypeRules(db, actor), 'forbidden', 'insufficient_role');
        await refusedWith(createBlockTypeRule(db, actor, input, registry), 'forbidden');
        await refusedWith(deleteBlockTypeRule(db, actor, rule.id), 'forbidden');
      }
      expect(
        await listBlockTypeRules(db, admin, registry).then((all) =>
          all.some((r) => r.id === rule.id),
        ),
      ).toBe(true);
    });

    it('refuses a type that is not registered, an unknown scope and a role that cannot edit', async () => {
      const { type, registry } = freshQuote();
      const input = {
        contentType: 'page' as const,
        blockType: type,
        scopeId: null,
        minRoleToAdd: null,
      };

      await refusedWith(
        createBlockTypeRule(db, admin, { ...input, blockType: `unknown_${suffix}` }, registry),
        'invalid_rule',
      );
      await refusedWith(
        createBlockTypeRule(db, admin, { ...input, scopeId: randomUUID() }, registry),
        'invalid_rule',
      );
      await refusedWith(
        createBlockTypeRule(db, admin, { ...input, scopeId: 'not-an-id' }, registry),
        'invalid_rule',
      );
      for (const role of ['member', 'viewer', 'public'] as const) {
        await refusedWith(
          createBlockTypeRule(db, admin, { ...input, minRoleToAdd: role }, registry),
          'invalid_rule',
        );
      }
      await refusedWith(
        createBlockTypeRule(db, admin, { ...input, contentType: 'menu' as ContentType }, registry),
        'invalid_rule',
      );
      expect(
        (await listBlockTypeRules(db, admin, registry)).filter((rule) => rule.blockType === type),
      ).toEqual([]);
    });

    it('refuses the same rule twice, whether the scope and the role are set or not', async () => {
      const { type, registry } = freshQuote();
      const scopeId = await makeScope('brule-dup');
      const inputs = [
        { contentType: 'page' as const, blockType: type, scopeId: null, minRoleToAdd: null },
        { contentType: 'page' as const, blockType: type, scopeId, minRoleToAdd: null },
        {
          contentType: 'page' as const,
          blockType: type,
          scopeId: null,
          minRoleToAdd: 'admin' as const,
        },
        {
          contentType: 'page' as const,
          blockType: type,
          scopeId,
          minRoleToAdd: 'manager' as const,
        },
      ];
      for (const input of inputs) await createBlockTypeRule(db, admin, input, registry);
      for (const input of inputs) {
        await refusedWith(createBlockTypeRule(db, admin, input, registry), 'duplicate_rule');
      }
    });

    it('lets a rule for a scope show the type to the editors of that scope only', async () => {
      const { type, registry } = freshQuote();
      const scopeA = await makeScope('brule-a');
      const scopeB = await makeScope('brule-b');
      const editorA = person('rule-ea', on('editor', scopeA));
      const editorB = person('rule-eb', on('editor', scopeB));
      const layoutA = await makeLayout();
      await createBlockTypeRule(
        db,
        admin,
        { contentType: 'page', blockType: type, scopeId: scopeA, minRoleToAdd: null },
        registry,
      );

      const typesFor = async (actor: Actor, scopeId: string) =>
        (await getLayoutForEditing(db, actor, layoutA.id, { scopeIds: [scopeId] }, registry))
          ?.allowedTypes;
      expect(await typesFor(editorA, scopeA)).toContain(type);
      expect(await typesFor(editorB, scopeB)).not.toContain(type);
      expect(await typesFor(editorA, scopeB)).not.toContain(type);
    });

    it('matches a rule for a scope when it is one of several scopes of the content', async () => {
      const { type, registry } = freshQuote();
      const scopeA = await makeScope('brule-multi-a');
      const scopeB = await makeScope('brule-multi-b');
      const scopeC = await makeScope('brule-multi-c');
      const layoutA = await makeLayout();
      await createBlockTypeRule(
        db,
        admin,
        { contentType: 'page', blockType: type, scopeId: scopeB, minRoleToAdd: null },
        registry,
      );
      const typesFor = async (scopeIds: string[]) =>
        (await getLayoutForEditing(db, globalEditor, layoutA.id, { scopeIds }, registry))
          ?.allowedTypes;
      expect(await typesFor([scopeA, scopeB])).toContain(type);
      expect(await typesFor([scopeB, scopeA])).toContain(type);
      expect(await typesFor([scopeA, scopeC])).not.toContain(type);
    });

    it('stops offering a type when its last rule goes, while blocks of that type still save', async () => {
      const { type, registry } = freshQuote();
      const rule = await createBlockTypeRule(
        db,
        admin,
        { contentType: 'page', blockType: type, scopeId: null, minRoleToAdd: null },
        registry,
      );
      const author = await persisted(person('rule-author', on('editor')));
      const created = await createLayout(db, author, nobody, 'page', registry).then(trackLayout);
      const blockId = randomUUID();
      const saved = await saveLayout(
        db,
        author,
        created.id,
        nobody,
        { expectedVersion: created.version, blocks: [quoteBlock(blockId, type, 'Un')] },
        registry,
      );
      expect(saved.allowedTypes).toContain(type);

      await deleteBlockTypeRule(db, admin, rule.id);

      const editable = await getLayoutForEditing(db, author, created.id, nobody, registry);
      expect(editable?.allowedTypes).not.toContain(type);
      expect(editable?.blocks).toHaveLength(1);
      // The block that exists stays editable; a new one of that type is refused.
      const edited = await saveLayout(
        db,
        author,
        created.id,
        nobody,
        { expectedVersion: saved.version, blocks: [quoteBlock(blockId, type, 'Deux')] },
        registry,
      );
      expect(edited.version).toBe(saved.version + 1);
      await refusedWith(
        saveLayout(
          db,
          author,
          created.id,
          nobody,
          {
            expectedVersion: edited.version,
            blocks: [quoteBlock(blockId, type), quoteBlock(randomUUID(), type)],
          },
          registry,
        ),
        'block_type_disabled',
      );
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
