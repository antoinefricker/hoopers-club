import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { lockSiteSettings } from '../test-site-settings-lock';
import { MAX_UPLOAD_BYTES, VARIANTS } from './constants';
import { MediaError, type MediaErrorCode } from './errors';
import { createMemoryStorage, type MemoryStorage } from './memory-storage.server';
import { deleteImage, updateImage, uploadImage } from './mutations.server';
import { getImage, listImages } from './queries.server';
import type { Bucket } from './storage.server';
import type { Image } from './types';
import { imageUsage, postSeoImageUsage, seoImageUsage, siteImageUsage } from './usage.server';

const {
  user,
  scopes,
  images,
  layouts,
  layoutBlocks,
  layoutBlockImages,
  pages,
  posts,
  siteSettings,
} = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('media module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  // The header images of the site are one row shared with other files: this file holds it while
  // it uses it, and puts the images back as it found them.
  let unlock: () => Promise<void>;
  let headerBefore: { headerImageId: string | null; headerLogoId: string | null };
  beforeAll(async () => {
    ({ db, close } = createDb());
    unlock = await lockSiteSettings(db);
    const [row] = await db.select().from(siteSettings);
    headerBefore = { headerImageId: row!.headerImageId, headerLogoId: row!.headerLogoId };
  }, 120_000);

  async function setHeaderImages(headerImageId: string | null, headerLogoId: string | null) {
    await db
      .update(siteSettings)
      .set({ headerImageId, headerLogoId })
      .where(eq(siteSettings.id, 1));
  }

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;

  const layoutIds: string[] = [];
  const pageIds: string[] = [];
  const pageLayoutIds: string[] = [];

  afterAll(async () => {
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        // The header keeps its images alive too.
        await setHeaderImages(headerBefore.headerImageId, headerBefore.headerLogoId);
        // Pages, posts and blocks keep their images alive, so they go first.
        await db.delete(posts).where(like(posts.slug, `%-${suffix}`));
        if (pageIds.length > 0) await db.delete(pages).where(inArray(pages.id, pageIds));
        if (pageLayoutIds.length > 0) {
          await db.delete(layouts).where(inArray(layouts.id, pageLayoutIds));
        }
        if (layoutIds.length > 0) await db.delete(layouts).where(inArray(layouts.id, layoutIds));
        await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
      });
    } finally {
      await unlock();
      await close();
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await setHeaderImages(headerBefore.headerImageId, headerBefore.headerLogoId);
  });

  const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
    role,
    scopeId,
  });

  /** Creates the account (images keep a reference to their uploader) and returns the actor. */
  async function person(name: string, ...assignments: Assignment[]): Promise<Actor> {
    const id = label(name);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    return { userId: id, assignments };
  }

  async function makeScope(name: string): Promise<string> {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: label(name) })
      .returning({ id: scopes.id });
    return created!.id;
  }

  async function png(width = 64, height = 48): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: '#2a7fff' } })
      .png()
      .toBuffer();
  }

  async function upload(
    storage: MemoryStorage,
    actor: Actor,
    options: { name?: string; altText?: string; minRole?: Role; scopeIds?: string[] } = {},
  ): Promise<Image> {
    return uploadImage(db, storage, actor, {
      file: { name: `${options.name ?? 'photo'}-${suffix}.png`, bytes: await png() },
      altText: options.altText ?? 'Une photo',
      minRole: options.minRole ?? 'viewer',
      scopeIds: options.scopeIds ?? [],
    });
  }

  const keysOf = (image: Pick<Image, 'id' | 'mimeType'>) =>
    VARIANTS.map((variant) =>
      variant === 'original'
        ? `images/${image.id}/original.png`
        : `images/${image.id}/${variant}.webp`,
    );

  /** Where the files of an image are: one bucket or the other, or nowhere. */
  function whereAre(storage: MemoryStorage, image: Pick<Image, 'id' | 'mimeType'>) {
    return keysOf(image).map((key) => {
      const found = (['public', 'private'] as Bucket[]).filter((bucket) =>
        storage.objects.has(`${bucket}/${key}`),
      );
      return found.length === 0 ? null : found.length === 1 ? found[0] : 'both';
    });
  }

  async function mediaErrorOf(attempt: Promise<unknown>): Promise<MediaError> {
    try {
      await attempt;
    } catch (error) {
      if (error instanceof MediaError) return error;
      throw error;
    }
    throw new Error('The call worked, but it should have been refused');
  }

  const refusedWith = async (attempt: Promise<unknown>, code: MediaErrorCode) =>
    expect((await mediaErrorOf(attempt)).code).toBe(code);

  /** A block of a new layout that uses the images, as a saved layout would store it. */
  async function useImages(imageIds: string[], blockMinRole: Role = 'public') {
    const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
    layoutIds.push(layout!.id);
    const [block] = await db
      .insert(layoutBlocks)
      .values({ layoutId: layout!.id, type: 'gallery', position: 0, minRole: blockMinRole })
      .returning();
    await db
      .insert(layoutBlockImages)
      .values(imageIds.map((imageId) => ({ blockId: block!.id, imageId })));
    return block!;
  }

  const rowsNamed = (name: string) =>
    db
      .select()
      .from(images)
      .where(eq(images.filename, `${name}-${suffix}.png`));

  describe('uploadImage', () => {
    it('stores the original and the three variants in the private bucket', async () => {
      const storage = createMemoryStorage();
      const editor = await person('up-editor', on('editor'));

      const image = await upload(storage, editor, { name: 'private', altText: '  Le gymnase  ' });

      expect(image).toMatchObject({
        filename: `private-${suffix}.png`,
        altText: 'Le gymnase',
        mimeType: 'image/png',
        width: 64,
        height: 48,
        minRole: 'viewer',
        scopeIds: [],
        createdBy: editor.userId,
      });
      expect(image.sizeBytes).toBeGreaterThan(0);
      expect(whereAre(storage, image)).toEqual(['private', 'private', 'private', 'private']);
      expect(storage.objects.get(`private/images/${image.id}/800.webp`)?.contentType).toBe(
        'image/webp',
      );
      expect(storage.objects.get(`private/images/${image.id}/original.png`)?.contentType).toBe(
        'image/png',
      );
      expect(await getImage(db, image.id)).toEqual(image);
    });

    it('puts a public image in the public bucket', async () => {
      const storage = createMemoryStorage();
      const editor = await person('pub-editor', on('editor'));

      const image = await upload(storage, editor, { name: 'public', minRole: 'public' });

      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('lets a scoped editor upload to their scope', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('upload-scope');
      const editor = await person('scoped-editor', on('editor', scopeId));

      const image = await upload(storage, editor, { name: 'scoped', scopeIds: [scopeId] });

      expect(image.scopeIds).toEqual([scopeId]);
    });

    it('refuses a viewer and a member, and stores nothing', async () => {
      const storage = createMemoryStorage();
      for (const actor of [await person('up-viewer'), await person('up-member', on('member'))]) {
        const error = await mediaErrorOf(upload(storage, actor, { name: 'refused-role' }));

        expect(error).toMatchObject({ code: 'forbidden', reason: 'insufficient_role' });
      }

      expect(storage.objects.size).toBe(0);
      expect(await rowsNamed('refused-role')).toHaveLength(0);
    });

    it('refuses a scoped editor with no scope, or on another scope', async () => {
      const storage = createMemoryStorage();
      const mine = await makeScope('mine');
      const other = await makeScope('other');
      const editor = await person('narrow-editor', on('editor', mine));

      for (const scopeIds of [[], [other], [mine, other]]) {
        const error = await mediaErrorOf(
          upload(storage, editor, { name: 'refused-scope', scopeIds }),
        );

        expect(error).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      }

      expect(storage.objects.size).toBe(0);
      expect(await rowsNamed('refused-scope')).toHaveLength(0);
    });

    it('uploads to several scopes and stores one link per scope', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('multi-up-a');
      const b = await makeScope('multi-up-b');
      const editor = await person('multi-up-editor', on('editor', a), on('editor', b));

      const image = await upload(storage, editor, { name: 'multi-up', scopeIds: [a, b] });

      expect([...image.scopeIds].sort()).toEqual([a, b].sort());
      const stored = await getImage(db, image.id);
      expect([...stored!.scopeIds].sort()).toEqual([a, b].sort());
    });

    it('refuses an upload to several scopes when the person lacks one, and stores nothing', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('multi-lack-a');
      const b = await makeScope('multi-lack-b');
      const editor = await person('multi-lack-editor', on('editor', a));

      const error = await mediaErrorOf(
        upload(storage, editor, { name: 'multi-lack', scopeIds: [a, b] }),
      );

      expect(error).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      expect(storage.objects.size).toBe(0);
      expect(await rowsNamed('multi-lack')).toHaveLength(0);
    });

    it('refuses a blank or too long alternative text, and stores nothing', async () => {
      const storage = createMemoryStorage();
      const editor = await person('alt-editor', on('editor'));

      await refusedWith(upload(storage, editor, { name: 'blank', altText: '   ' }), 'alt_required');
      await refusedWith(
        upload(storage, editor, { name: 'long', altText: 'x'.repeat(301) }),
        'alt_too_long',
      );
      await upload(storage, editor, { name: 'limit', altText: 'x'.repeat(300) });

      expect(storage.objects.size).toBe(4);
      expect(await rowsNamed('blank')).toHaveLength(0);
      expect(await rowsNamed('long')).toHaveLength(0);
    });

    it('refuses a file that is not an image, and stores nothing', async () => {
      const storage = createMemoryStorage();
      const editor = await person('fake-editor', on('editor'));

      const attempt = uploadImage(db, storage, editor, {
        file: { name: `photo-${suffix}.png`, bytes: Buffer.from('<html>not an image</html>') },
        altText: 'Faux',
        minRole: 'viewer',
        scopeIds: [],
      });

      await refusedWith(attempt, 'unsupported_format');
      expect(storage.objects.size).toBe(0);
    });

    it('refuses a file above the size limit', async () => {
      const storage = createMemoryStorage();
      const editor = await person('big-editor', on('editor'));

      const attempt = uploadImage(db, storage, editor, {
        file: { name: `big-${suffix}.png`, bytes: Buffer.alloc(MAX_UPLOAD_BYTES + 1) },
        altText: 'Trop gros',
        minRole: 'viewer',
        scopeIds: [],
      });

      await refusedWith(attempt, 'too_large');
    });

    it('cuts a long file name and never uses it in a storage key', async () => {
      const storage = createMemoryStorage();
      const editor = await person('name-editor', on('editor'));
      const longName = `${'a'.repeat(300)}-${suffix}.png`;

      const image = await uploadImage(db, storage, editor, {
        file: { name: longName, bytes: await png() },
        altText: 'Nom long',
        minRole: 'viewer',
        scopeIds: [],
      });

      expect(image.filename).toHaveLength(200);
      for (const key of keysOf(image)) {
        expect(storage.objects.has(`private/${key}`)).toBe(true);
        expect(key).not.toContain('aaaa');
      }
      await db.delete(images).where(eq(images.id, image.id));
    });

    it('removes the stored files when the row cannot be inserted', async () => {
      const storage = createMemoryStorage();
      const editor = await person('orphan-editor', on('editor'));

      // A global editor may choose any scope, so the rules pass, but this one does not exist.
      const attempt = upload(storage, editor, { name: 'orphan', scopeIds: [randomUUID()] });

      await refusedWith(attempt, 'scope_not_found');
      expect(storage.objects.size).toBe(0);
    });

    it('removes the files already written when the storage fails halfway', async () => {
      const storage = createMemoryStorage();
      const editor = await person('half-editor', on('editor'));
      const put = storage.put.bind(storage);
      let calls = 0;
      storage.put = async (...args) => {
        if (++calls === 3) throw new Error('storage unavailable');
        return put(...args);
      };

      await refusedWith(upload(storage, editor, { name: 'halfway' }), 'storage_failed');

      expect(storage.objects.size).toBe(0);
      expect(await rowsNamed('halfway')).toHaveLength(0);
    });
  });

  describe('getImage', () => {
    it('finds nothing for an unknown id or something that is not an id', async () => {
      expect(await getImage(db, randomUUID())).toBeNull();
      expect(await getImage(db, 'not-a-uuid')).toBeNull();
      expect(await getImage(db, '')).toBeNull();
    });
  });

  describe('listImages', () => {
    it('shows an image to those who may view it and hides it from the others', async () => {
      const storage = createMemoryStorage();
      const scopeA = await makeScope('list-a');
      const scopeB = await makeScope('list-b');
      const uploader = await person('list-uploader', on('editor'));
      const restricted = await upload(storage, uploader, {
        name: 'restricted',
        minRole: 'editor',
        scopeIds: [scopeA],
      });
      const open = await upload(storage, uploader, { name: 'open', minRole: 'viewer' });
      const editorA = await person('list-editor-a', on('editor', scopeA));
      const editorB = await person('list-editor-b', on('editor', scopeB));
      const member = await person('list-member', on('member'));

      const ids = async (actor: Actor) =>
        (await listImages(db, actor, { query: suffix, pageSize: 100 })).images.map(
          (image) => image.id,
        );

      expect(await ids(editorA)).toEqual(expect.arrayContaining([restricted.id, open.id]));
      expect(await ids(editorB)).toContain(open.id);
      expect(await ids(editorB)).not.toContain(restricted.id);
      expect(await ids(member)).not.toContain(restricted.id);
      expect(await ids(uploader)).toContain(restricted.id);
    });

    it('counts only what the actor may see', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('count-scope');
      const uploader = await person('count-uploader', on('editor'));
      for (const name of ['c1', 'c2']) {
        await upload(storage, uploader, { name, minRole: 'editor', scopeIds: [scopeId] });
      }
      await upload(storage, uploader, { name: 'c3' });
      const outsider = await person('count-outsider', on('member'));

      const seen = await listImages(db, outsider, { query: suffix, pageSize: 200 });
      const mine = await listImages(db, uploader, { query: suffix, pageSize: 200 });

      expect(seen.images.filter((image) => /^c\d-/.test(image.filename))).toHaveLength(1);
      expect(seen.total).toBe(seen.images.length);
      expect(mine.images.filter((image) => /^c\d-/.test(image.filename))).toHaveLength(3);
    });

    it('searches the file name and the alternative text, whatever the case', async () => {
      const storage = createMemoryStorage();
      const editor = await person('search-editor', on('editor'));
      const byName = await upload(storage, editor, { name: 'Tournoi-Printemps' });
      const byAlt = await upload(storage, editor, {
        name: 'zzz',
        altText: 'Remise des COUPES au gymnase',
      });

      const named = await listImages(db, editor, { query: 'tournoi-printemps' });
      const alt = await listImages(db, editor, { query: 'remise des coupes' });
      const none = await listImages(db, editor, { query: `nothing-${randomUUID()}` });

      expect(named.images.map((image) => image.id)).toEqual([byName.id]);
      expect(alt.images.map((image) => image.id)).toEqual([byAlt.id]);
      expect(none).toMatchObject({ images: [], total: 0 });
    });

    it('does not read % or _ in a search as wildcards', async () => {
      const storage = createMemoryStorage();
      const editor = await person('wild-editor', on('editor'));
      await upload(storage, editor, { name: 'wild-one' });

      const found = await listImages(db, editor, { query: `%_${suffix}` });

      expect(found.total).toBe(0);
    });

    it('pages the results, newest first', async () => {
      const storage = createMemoryStorage();
      const editor = await person('page-editor', on('editor'));
      const made: Image[] = [];
      for (const name of ['p1', 'p2', 'p3']) {
        made.push(
          await upload(storage, editor, { name: `page-${name}`, altText: `Page ${suffix}` }),
        );
      }

      const first = await listImages(db, editor, { query: `Page ${suffix}`, pageSize: 2, page: 1 });
      const second = await listImages(db, editor, {
        query: `Page ${suffix}`,
        pageSize: 2,
        page: 2,
      });

      expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      expect(first.images.map((image) => image.id)).toEqual([made[2]!.id, made[1]!.id]);
      expect(second.images.map((image) => image.id)).toEqual([made[0]!.id]);
    });

    it('keeps only the images of one minimum role, and counts only those', async () => {
      const storage = createMemoryStorage();
      const editor = await person('role-editor', on('editor'));
      const tag = `role-${randomUUID()}`;
      const open = await upload(storage, editor, { name: `${tag}-a`, minRole: 'public' });
      await upload(storage, editor, { name: `${tag}-b`, minRole: 'viewer' });
      await upload(storage, editor, { name: `${tag}-c`, minRole: 'editor' });

      const everything = await listImages(db, editor, { query: tag });
      const publicOnly = await listImages(db, editor, { query: tag, minRole: 'public' });

      expect(everything.total).toBe(3);
      expect(publicOnly.images.map((image) => image.id)).toEqual([open.id]);
      expect(publicOnly.total).toBe(1);
    });

    it('keeps only the images of one scope, or of no scope, and counts only those', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('filter-scope');
      const editor = await person('scope-filter-editor', on('editor'));
      const tag = `scope-${randomUUID()}`;
      const scoped = await upload(storage, editor, { name: `${tag}-a`, scopeIds: [scopeId] });
      const loose = await upload(storage, editor, { name: `${tag}-b` });

      const inScope = await listImages(db, editor, { query: tag, scopeId });
      const noScope = await listImages(db, editor, { query: tag, scopeId: null });
      const any = await listImages(db, editor, { query: tag });

      expect(inScope.images.map((image) => image.id)).toEqual([scoped.id]);
      expect(inScope.total).toBe(1);
      expect(noScope.images.map((image) => image.id)).toEqual([loose.id]);
      expect(any.total).toBe(2);
    });

    it('shows an image with two scopes to someone who holds only one, once', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('two-a');
      const b = await makeScope('two-b');
      const c = await makeScope('two-c');
      const uploader = await person('two-uploader', on('editor'));
      const tag = `two-${randomUUID()}`;
      const both = await upload(storage, uploader, {
        name: tag,
        minRole: 'editor',
        scopeIds: [a, b],
      });
      const editorA = await person('two-editor-a', on('editor', a));
      const editorB = await person('two-editor-b', on('editor', b));
      const editorC = await person('two-editor-c', on('editor', c));

      for (const actor of [editorA, editorB]) {
        const seen = await listImages(db, actor, { query: tag });
        expect(seen.images.map((image) => image.id)).toEqual([both.id]);
        expect(seen.total).toBe(1);
      }
      expect((await listImages(db, editorC, { query: tag })).total).toBe(0);
    });

    it('lists an image with several scopes once, whatever the scope filter', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('dupfree-a');
      const b = await makeScope('dupfree-b');
      const uploader = await person('dupfree-uploader', on('editor'));
      const tag = `dupfree-${randomUUID()}`;
      const both = await upload(storage, uploader, { name: `${tag}-1`, scopeIds: [a, b] });
      const onlyB = await upload(storage, uploader, { name: `${tag}-2`, scopeIds: [b] });
      const loose = await upload(storage, uploader, { name: `${tag}-3` });

      const all = await listImages(db, uploader, { query: tag });
      const inA = await listImages(db, uploader, { query: tag, scopeId: a });
      const inB = await listImages(db, uploader, { query: tag, scopeId: b });
      const none = await listImages(db, uploader, { query: tag, scopeId: null });

      expect(all.total).toBe(3);
      expect(all.images).toHaveLength(3);
      expect(inA.images.map((image) => image.id)).toEqual([both.id]);
      expect(inB.images.map((image) => image.id).sort()).toEqual([both.id, onlyB.id].sort());
      expect(inB.total).toBe(2);
      expect(none.images.map((image) => image.id)).toEqual([loose.id]);
      expect(none.total).toBe(1);
      expect(inB.images.find((image) => image.id === both.id)?.scopeIds).toHaveLength(2);
    });

    it('keeps only the images a given role can view, and counts only those', async () => {
      const storage = createMemoryStorage();
      const editor = await person('visible-by-editor', on('editor'));
      const tag = `visible-${randomUUID()}`;
      const open = await upload(storage, editor, { name: `${tag}-a`, minRole: 'public' });
      const signedIn = await upload(storage, editor, { name: `${tag}-b`, minRole: 'viewer' });
      await upload(storage, editor, { name: `${tag}-c`, minRole: 'editor' });

      const byViewer = await listImages(db, editor, { query: tag, visibleBy: 'viewer' });
      const byPublic = await listImages(db, editor, { query: tag, visibleBy: 'public' });
      const byEditor = await listImages(db, editor, { query: tag, visibleBy: 'editor' });

      expect(byViewer.images.map((image) => image.id).sort()).toEqual(
        [open.id, signedIn.id].sort(),
      );
      expect(byViewer.total).toBe(2);
      expect(byPublic.images.map((image) => image.id)).toEqual([open.id]);
      expect(byEditor.total).toBe(3);
    });

    it('never shows an image the actor may not view, whatever the role asked for', async () => {
      const storage = createMemoryStorage();
      const editor = await person('role-hidden-editor', on('editor'));
      const member = await person('role-hidden-member', on('member'));
      const tag = `hidden-${randomUUID()}`;
      await upload(storage, editor, { name: tag, minRole: 'editor' });

      const asked = await listImages(db, member, { query: tag, minRole: 'editor' });

      expect(asked).toMatchObject({ images: [], total: 0 });
    });
  });

  describe('updateImage', () => {
    it('lets an editor of the scope change the alternative text', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('alt-scope');
      const editor = await person('edit-alt', on('editor', scopeId));
      const image = await upload(storage, editor, { name: 'alt', scopeIds: [scopeId] });

      const updated = await updateImage(db, storage, editor, image.id, { altText: ' Nouveau ' });

      expect(updated.altText).toBe('Nouveau');
      expect((await getImage(db, image.id))?.altText).toBe('Nouveau');
    });

    it('refuses a blank alternative text and an editor of another scope', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('alt2-scope');
      const owner = await person('alt2-owner', on('editor', scopeId));
      const stranger = await person('alt2-stranger', on('editor', await makeScope('alt2-other')));
      const image = await upload(storage, owner, { name: 'alt2', scopeIds: [scopeId] });

      await refusedWith(
        updateImage(db, storage, owner, image.id, { altText: ' ' }),
        'alt_required',
      );
      const error = await mediaErrorOf(
        updateImage(db, storage, stranger, image.id, { altText: 'Piraté' }),
      );

      expect(error).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      expect((await getImage(db, image.id))?.altText).toBe('Une photo');
    });

    it('refuses an unknown image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('ghost-editor', on('editor'));

      await refusedWith(
        updateImage(db, storage, editor, randomUUID(), { altText: 'x' }),
        'not_found',
      );
      await refusedWith(updateImage(db, storage, editor, 'nope', { altText: 'x' }), 'not_found');
    });

    it('does not let an editor change who sees an image, even their own', async () => {
      const storage = createMemoryStorage();
      const editor = await person('vis-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'vis-own' });

      const error = await mediaErrorOf(
        updateImage(db, storage, editor, image.id, { minRole: 'public' }),
      );

      expect(error).toMatchObject({ code: 'forbidden', reason: 'insufficient_role' });
      expect((await getImage(db, image.id))?.minRole).toBe('viewer');
    });

    it('moves the files to the private bucket when a public image becomes restricted', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('move-up', on('editor'));
      const manager = await person('move-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'to-private', minRole: 'public' });

      const updated = await updateImage(db, storage, manager, image.id, { minRole: 'member' });

      expect(updated.minRole).toBe('member');
      expect(whereAre(storage, image)).toEqual(['private', 'private', 'private', 'private']);
    });

    it('moves the files to the public bucket when a restricted image becomes public', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('move2-up', on('editor'));
      const manager = await person('move2-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'to-public' });

      await updateImage(db, storage, manager, image.id, { minRole: 'public' });

      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('keeps the files where they are when it stays in the same bucket', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('same-up', on('editor'));
      const manager = await person('same-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'same-bucket' });
      const put = vi.spyOn(storage, 'put');
      const copy = vi.spyOn(storage, 'copy');

      await updateImage(db, storage, manager, image.id, { minRole: 'editor' });

      expect(copy).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
      expect(whereAre(storage, image)).toEqual(['private', 'private', 'private', 'private']);
    });

    it('moves an image to another scope, but only for a manager who holds the new one', async () => {
      const storage = createMemoryStorage();
      const from = await makeScope('from-scope');
      const to = await makeScope('to-scope');
      const uploader = await person('scope-up', on('editor'));
      const globalManager = await person('scope-gm', on('manager'));
      const scopedManager = await person('scope-sm', on('manager', from));
      const image = await upload(storage, uploader, { name: 'scope-move', scopeIds: [from] });

      const refused = await mediaErrorOf(
        updateImage(db, storage, scopedManager, image.id, { scopeIds: [to] }),
      );
      const moved = await updateImage(db, storage, globalManager, image.id, { scopeIds: [to] });
      const unscoped = await updateImage(db, storage, globalManager, image.id, { scopeIds: [] });

      expect(refused).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      expect(moved.scopeIds).toEqual([to]);
      expect(unscoped.scopeIds).toEqual([]);
    });

    it('keeps a scope the scoped manager does not hold, and refuses to add or remove one', async () => {
      const storage = createMemoryStorage();
      const mine = await makeScope('keep-mine');
      const theirs = await makeScope('keep-theirs');
      const extra = await makeScope('keep-extra');
      const uploader = await person('keep-up', on('editor'));
      const manager = await person('keep-sm', on('manager', mine));
      const image = await upload(storage, uploader, {
        name: 'keep-scope',
        scopeIds: [mine, theirs],
      });

      const kept = await updateImage(db, storage, manager, image.id, {
        minRole: 'editor',
        scopeIds: [mine, theirs],
      });
      const added = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { scopeIds: [mine, theirs, extra] }),
      );
      const removed = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { scopeIds: [mine] }),
      );
      const emptied = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { scopeIds: [] }),
      );

      expect([...kept.scopeIds].sort()).toEqual([mine, theirs].sort());
      for (const error of [added, removed, emptied]) {
        expect(error).toMatchObject({ code: 'forbidden', reason: 'out_of_scope' });
      }
      expect([...(await getImage(db, image.id))!.scopeIds].sort()).toEqual([mine, theirs].sort());
    });

    it('lets a manager swap a scope they hold for another they hold, keeping the others', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('swap-a');
      const b = await makeScope('swap-b');
      const theirs = await makeScope('swap-theirs');
      const uploader = await person('swap-up', on('editor'));
      const manager = await person('swap-sm', on('manager', a), on('manager', b));
      const image = await upload(storage, uploader, { name: 'swap-scope', scopeIds: [a, theirs] });

      const swapped = await updateImage(db, storage, manager, image.id, {
        scopeIds: [b, theirs],
      });

      expect([...swapped.scopeIds].sort()).toEqual([b, theirs].sort());
      expect([...(await getImage(db, image.id))!.scopeIds].sort()).toEqual([b, theirs].sort());
    });

    it('lets a global manager give an image several scopes, then none', async () => {
      const storage = createMemoryStorage();
      const a = await makeScope('gm-a');
      const b = await makeScope('gm-b');
      const uploader = await person('gm-up', on('editor'));
      const globalManager = await person('gm-gm', on('manager'));
      const image = await upload(storage, uploader, { name: 'gm-scopes' });

      const several = await updateImage(db, storage, globalManager, image.id, {
        scopeIds: [a, b],
      });
      const none = await updateImage(db, storage, globalManager, image.id, { scopeIds: [] });

      expect([...several.scopeIds].sort()).toEqual([a, b].sort());
      expect(none.scopeIds).toEqual([]);
    });

    it('changes nothing, and touches no file, when the patch changes nothing', async () => {
      const storage = createMemoryStorage();
      const editor = await person('noop-editor', on('editor'));
      const manager = await person('noop-manager', on('manager'));
      const image = await upload(storage, editor, { name: 'noop' });
      const copy = vi.spyOn(storage, 'copy');

      const same = await updateImage(db, storage, manager, image.id, {
        minRole: 'viewer',
        scopeIds: [],
      });
      const empty = await updateImage(db, storage, editor, image.id, {});

      expect(same).toEqual(image);
      expect(empty).toEqual(image);
      expect(copy).not.toHaveBeenCalled();
    });

    it('stays public and complete when the public copies cannot be deleted', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('fail-up', on('editor'));
      const manager = await person('fail-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'fail-remove', minRole: 'public' });
      const remove = storage.remove.bind(storage);
      storage.remove = async (bucket, keys) => {
        if (bucket === 'public') throw new Error('storage unavailable');
        return remove(bucket, keys);
      };

      await refusedWith(
        updateImage(db, storage, manager, image.id, { minRole: 'editor' }),
        'storage_failed',
      );

      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('keeps the private copies when the public files are half deleted and cannot be restored', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('half-up', on('editor'));
      const manager = await person('half-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'half-remove', minRole: 'public' });
      const remove = storage.remove.bind(storage);
      storage.remove = async (bucket, keys) => {
        if (bucket === 'public') {
          await remove(bucket, keys.slice(0, 2));
          throw new Error('storage unavailable');
        }
        return remove(bucket, keys);
      };
      const copy = storage.copy.bind(storage);
      let copies = 0;
      storage.copy = async (from, to, key) => {
        // The first four copies fill the private bucket, the restore then fails.
        if (++copies > 4) throw new Error('storage unavailable');
        return copy(from, to, key);
      };

      await refusedWith(
        updateImage(db, storage, manager, image.id, { minRole: 'editor' }),
        'storage_failed',
      );

      // The row stays public. Two public files are gone, so the private copies are all that is left.
      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['private', 'private', 'both', 'both']);
    });

    it('leaves the image as it was when the files cannot be copied', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('copy-up', on('editor'));
      const manager = await person('copy-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'fail-copy', minRole: 'public' });
      const copy = storage.copy.bind(storage);
      let calls = 0;
      storage.copy = async (...args) => {
        if (++calls === 3) throw new Error('storage unavailable');
        return copy(...args);
      };

      await refusedWith(
        updateImage(db, storage, manager, image.id, { minRole: 'editor' }),
        'storage_failed',
      );

      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('ends in one consistent state when two changes arrive at once', async () => {
      const storage = createMemoryStorage();
      const uploader = await person('race-up', on('editor'));
      const manager = await person('race-manager', on('manager'));
      const image = await upload(storage, uploader, { name: 'race' });

      await Promise.all([
        updateImage(db, storage, manager, image.id, { minRole: 'public' }),
        updateImage(db, storage, manager, image.id, { minRole: 'editor' }),
        updateImage(db, storage, manager, image.id, { minRole: 'public' }),
        updateImage(db, storage, manager, image.id, { minRole: 'member' }),
      ]);

      const final = await getImage(db, image.id);
      const bucket = final?.minRole === 'public' ? 'public' : 'private';
      expect(whereAre(storage, image)).toEqual([bucket, bucket, bucket, bucket]);
    });
  });

  describe('deleteImage', () => {
    it('removes the row and every file', async () => {
      const storage = createMemoryStorage();
      const editor = await person('del-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'del-own', minRole: 'public' });

      await deleteImage(db, storage, editor, image.id);

      expect(await getImage(db, image.id)).toBeNull();
      expect(storage.objects.size).toBe(0);
    });

    it('does not let an editor delete the image of another editor', async () => {
      const storage = createMemoryStorage();
      const owner = await person('del-owner', on('editor'));
      const other = await person('del-other', on('editor'));
      const image = await upload(storage, owner, { name: 'del-foreign' });

      const error = await mediaErrorOf(deleteImage(db, storage, other, image.id));

      expect(error).toMatchObject({ code: 'forbidden', reason: 'not_uploader' });
      expect(await getImage(db, image.id)).not.toBeNull();
      expect(whereAre(storage, image)).toEqual(['private', 'private', 'private', 'private']);
    });

    it('lets a manager of the scope delete the image of an editor, and not outside it', async () => {
      const storage = createMemoryStorage();
      const scopeId = await makeScope('del-scope');
      const owner = await person('del-scoped-owner', on('editor'));
      const inside = await person('del-inside', on('manager', scopeId));
      const outside = await person('del-outside', on('manager', await makeScope('del-elsewhere')));
      const image = await upload(storage, owner, { name: 'del-managed', scopeIds: [scopeId] });

      await refusedWith(deleteImage(db, storage, outside, image.id), 'forbidden');
      await deleteImage(db, storage, inside, image.id);

      expect(await getImage(db, image.id)).toBeNull();
    });

    it('refuses an unknown image', async () => {
      const storage = createMemoryStorage();
      const admin = await person('del-admin', on('admin'));

      await refusedWith(deleteImage(db, storage, admin, randomUUID()), 'not_found');
      await refusedWith(deleteImage(db, storage, admin, 'nope'), 'not_found');
    });

    it('still deletes the row, and reports the problem, when the files cannot be removed', async () => {
      const storage = createMemoryStorage();
      const editor = await person('del-fail-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'del-storage-down' });
      storage.remove = async () => {
        throw new Error('storage unavailable');
      };
      const report = vi.spyOn(console, 'error').mockImplementation(() => {});

      await deleteImage(db, storage, editor, image.id);

      expect(await getImage(db, image.id)).toBeNull();
      expect(report).toHaveBeenCalledOnce();
      expect(String(report.mock.calls[0]?.[0])).toContain(image.id);
    });
  });
  describe('imageUsage', () => {
    it('counts the blocks, the lowest role and the public blocks of several images at once', async () => {
      const storage = createMemoryStorage();
      const editor = await person('use-editor', on('editor'));
      const both = await upload(storage, editor, { name: 'use-both', minRole: 'public' });
      const one = await upload(storage, editor, { name: 'use-one', minRole: 'public' });
      const none = await upload(storage, editor, { name: 'use-none' });
      await useImages([both.id], 'public');
      await useImages([both.id, one.id], 'manager');
      await useImages([both.id], 'editor');

      const usage = await imageUsage(db, [both.id, one.id, none.id]);

      expect(usage.get(both.id)).toEqual({ blocks: 3, lowestMinRole: 'public', publicBlocks: 1 });
      expect(usage.get(one.id)).toEqual({ blocks: 1, lowestMinRole: 'manager', publicBlocks: 0 });
      expect(usage.has(none.id)).toBe(false);
    });

    it('answers nothing for no image', async () => {
      expect((await imageUsage(db, [])).size).toBe(0);
    });
  });

  /** A page that uses the image as its SEO image. */
  async function useAsSeoImage(imageId: string) {
    const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
    pageLayoutIds.push(layout!.id);
    const slug = `seo-${randomUUID().slice(0, 8)}-${suffix}`;
    const [page] = await db
      .insert(pages)
      .values({
        layoutId: layout!.id,
        slug,
        path: slug,
        position: 0,
        title: 'Page',
        seoImageId: imageId,
      })
      .returning();
    pageIds.push(page!.id);
    return page!;
  }

  describe('images that pages use', () => {
    it('counts the pages that use each image as their SEO image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('seo-count-editor', on('editor'));
      const used = await upload(storage, editor, { name: 'seo-count', minRole: 'public' });
      const unused = await upload(storage, editor, { name: 'seo-count-none', minRole: 'public' });
      await useAsSeoImage(used.id);
      await useAsSeoImage(used.id);

      const usage = await seoImageUsage(db, [used.id, unused.id]);

      expect(usage.get(used.id)).toBe(2);
      expect(usage.has(unused.id)).toBe(false);
      expect((await seoImageUsage(db, [])).size).toBe(0);
    });

    it('refuses to delete an image that a page uses, and deletes it once the page lets go', async () => {
      const storage = createMemoryStorage();
      const editor = await person('seo-del-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'seo-del', minRole: 'public' });
      const page = await useAsSeoImage(image.id);

      const error = await mediaErrorOf(deleteImage(db, storage, editor, image.id));

      expect(error).toMatchObject({ code: 'in_use', blocks: 0, pages: 1 });
      expect(await getImage(db, image.id)).not.toBeNull();

      await db.update(pages).set({ seoImageId: null }).where(eq(pages.id, page.id));
      await deleteImage(db, storage, editor, image.id);
      expect(await getImage(db, image.id)).toBeNull();
    });

    it('reports blocks and pages together', async () => {
      const storage = createMemoryStorage();
      const editor = await person('seo-both-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'seo-both', minRole: 'public' });
      await useAsSeoImage(image.id);
      await useImages([image.id]);

      const error = await mediaErrorOf(deleteImage(db, storage, editor, image.id));

      expect(error).toMatchObject({ code: 'in_use', blocks: 1, pages: 1 });
    });

    it('refuses to restrict an image that a page uses, and keeps its files public', async () => {
      const storage = createMemoryStorage();
      const manager = await person('seo-restrict-manager', on('manager'));
      const image = await upload(storage, manager, { name: 'seo-restrict', minRole: 'public' });
      await useAsSeoImage(image.id);

      const error = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { minRole: 'viewer' }),
      );

      expect(error).toMatchObject({ code: 'used_by_page', pages: 1 });
      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('lets the alternative text change while a page uses the image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('seo-alt-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'seo-alt', minRole: 'public' });
      await useAsSeoImage(image.id);

      const updated = await updateImage(db, storage, editor, image.id, { altText: 'Nouveau' });

      expect(updated.altText).toBe('Nouveau');
    });
  });

  async function useAsPostSeoImage(imageId: string) {
    const [layout] = await db.insert(layouts).values({ contentType: 'post' }).returning();
    pageLayoutIds.push(layout!.id);
    const [post] = await db
      .insert(posts)
      .values({
        layoutId: layout!.id,
        slug: `seo-${randomUUID().slice(0, 8)}-${suffix}`,
        title: 'Article',
        seoImageId: imageId,
      })
      .returning();
    return post!;
  }

  describe('images that posts use', () => {
    it('counts the posts that use each image as their SEO image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('post-count-editor', on('editor'));
      const used = await upload(storage, editor, { name: 'post-count', minRole: 'public' });
      const unused = await upload(storage, editor, { name: 'post-count-none', minRole: 'public' });
      await useAsPostSeoImage(used.id);
      await useAsPostSeoImage(used.id);

      const usage = await postSeoImageUsage(db, [used.id, unused.id]);

      expect(usage.get(used.id)).toBe(2);
      expect(usage.has(unused.id)).toBe(false);
      expect((await postSeoImageUsage(db, [])).size).toBe(0);
    });

    it('refuses to delete an image that a post uses, and deletes it once the post lets go', async () => {
      const storage = createMemoryStorage();
      const editor = await person('post-del-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'post-del', minRole: 'public' });
      const post = await useAsPostSeoImage(image.id);

      const error = await mediaErrorOf(deleteImage(db, storage, editor, image.id));

      expect(error).toMatchObject({ code: 'in_use', blocks: 0, pages: 0, posts: 1 });
      await db.update(posts).set({ seoImageId: null }).where(eq(posts.id, post.id));
      await deleteImage(db, storage, editor, image.id);
      expect(await getImage(db, image.id)).toBeNull();
    });

    it('refuses to restrict an image that a post uses, and keeps its files public', async () => {
      const storage = createMemoryStorage();
      const manager = await person('post-restrict-manager', on('manager'));
      const image = await upload(storage, manager, { name: 'post-restrict', minRole: 'public' });
      await useAsPostSeoImage(image.id);

      const error = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { minRole: 'viewer' }),
      );

      expect(error).toMatchObject({ code: 'used_by_post', posts: 1 });
      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });
  });

  describe('images that the header of the site uses', () => {
    it('tells which images are the banner, the logo or both', async () => {
      const storage = createMemoryStorage();
      const manager = await person('site-usage-manager', on('manager'));
      const banner = await upload(storage, manager, { name: 'site-banner', minRole: 'public' });
      const logo = await upload(storage, manager, { name: 'site-logo', minRole: 'public' });
      const both = await upload(storage, manager, { name: 'site-both', minRole: 'public' });
      const unused = await upload(storage, manager, { name: 'site-none', minRole: 'public' });

      await setHeaderImages(banner.id, logo.id);
      const usage = await siteImageUsage(db, [banner.id, logo.id, unused.id]);
      expect(usage.get(banner.id)).toEqual({ banner: true, logo: false });
      expect(usage.get(logo.id)).toEqual({ banner: false, logo: true });
      expect(usage.has(unused.id)).toBe(false);

      await setHeaderImages(both.id, both.id);
      expect((await siteImageUsage(db, [both.id])).get(both.id)).toEqual({
        banner: true,
        logo: true,
      });
      expect((await siteImageUsage(db, [])).size).toBe(0);
    });

    it.each([
      ['banner', (id: string) => [id, null] as const],
      ['logo', (id: string) => [null, id] as const],
      ['banner and logo', (id: string) => [id, id] as const],
    ])(
      'refuses to restrict or delete an image used as %s, and frees it once the header lets go',
      async (name, header) => {
        const storage = createMemoryStorage();
        const manager = await person(`site-guard-${name.replaceAll(' ', '-')}`, on('manager'));
        const image = await upload(storage, manager, {
          name: `site-guard-${name.replaceAll(' ', '-')}`,
          minRole: 'public',
        });
        const [banner, logo] = header(image.id);
        await setHeaderImages(banner, logo);

        expect(
          await mediaErrorOf(updateImage(db, storage, manager, image.id, { minRole: 'viewer' })),
        ).toMatchObject({ code: 'used_by_site' });
        expect((await getImage(db, image.id))?.minRole).toBe('public');
        expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);

        expect(await mediaErrorOf(deleteImage(db, storage, manager, image.id))).toMatchObject({
          code: 'in_use',
          blocks: 0,
          pages: 0,
          site: true,
        });
        expect(await getImage(db, image.id)).not.toBeNull();

        await setHeaderImages(null, null);
        await updateImage(db, storage, manager, image.id, { minRole: 'viewer' });
        await deleteImage(db, storage, manager, image.id);
        expect(await getImage(db, image.id)).toBeNull();
      },
    );

    it('lets the alternative text change, and leaves the other images alone', async () => {
      const storage = createMemoryStorage();
      const manager = await person('site-other-manager', on('manager'));
      const used = await upload(storage, manager, { name: 'site-used', minRole: 'public' });
      const other = await upload(storage, manager, { name: 'site-other', minRole: 'public' });
      await setHeaderImages(used.id, null);

      expect(
        (await updateImage(db, storage, manager, used.id, { altText: 'Nouveau' })).altText,
      ).toBe('Nouveau');
      await updateImage(db, storage, manager, other.id, { minRole: 'viewer' });
      await deleteImage(db, storage, manager, other.id);
      expect(await getImage(db, other.id)).toBeNull();
    });

    it('reports the header together with the blocks and the pages that use the image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('site-all-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'site-all', minRole: 'public' });
      await useAsSeoImage(image.id);
      await useImages([image.id]);
      await setHeaderImages(image.id, null);

      expect(await mediaErrorOf(deleteImage(db, storage, editor, image.id))).toMatchObject({
        code: 'in_use',
        blocks: 1,
        pages: 1,
        site: true,
      });
    });
  });

  describe('images that blocks use', () => {
    it('refuses to delete an image in use, counts the blocks, and deletes it once they let go', async () => {
      const storage = createMemoryStorage();
      const editor = await person('inuse-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'inuse', minRole: 'public' });
      const first = await useImages([image.id]);
      await useImages([image.id], 'editor');

      const error = await mediaErrorOf(deleteImage(db, storage, editor, image.id));

      expect(error).toMatchObject({ code: 'in_use', blocks: 2 });
      expect(await getImage(db, image.id)).not.toBeNull();
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);

      await db.delete(layouts).where(inArray(layouts.id, layoutIds));
      layoutIds.length = 0;
      await deleteImage(db, storage, editor, image.id);

      expect(first.id).toBeTruthy();
      expect(await getImage(db, image.id)).toBeNull();
    });

    it('refuses raising an image above the role of a block that uses it', async () => {
      const storage = createMemoryStorage();
      const manager = await person('raise-manager', on('manager'));
      const image = await upload(storage, manager, { name: 'raise', minRole: 'public' });
      await useImages([image.id], 'member');

      const error = await mediaErrorOf(
        updateImage(db, storage, manager, image.id, { minRole: 'editor' }),
      );

      expect(error).toMatchObject({ code: 'used_by_lower_block', blocks: 1 });
      expect((await getImage(db, image.id))?.minRole).toBe('public');
      expect(whereAre(storage, image)).toEqual(['public', 'public', 'public', 'public']);
    });

    it('accepts raising an image to the role of the lowest block, and lowering it', async () => {
      const storage = createMemoryStorage();
      const manager = await person('equal-manager', on('manager'));
      const image = await upload(storage, manager, { name: 'equal', minRole: 'public' });
      await useImages([image.id], 'member');
      await useImages([image.id], 'manager');

      const raised = await updateImage(db, storage, manager, image.id, { minRole: 'member' });
      const lowered = await updateImage(db, storage, manager, image.id, { minRole: 'viewer' });

      expect(raised.minRole).toBe('member');
      expect(lowered.minRole).toBe('viewer');
    });

    it('lets the alternative text change while blocks use the image', async () => {
      const storage = createMemoryStorage();
      const editor = await person('alt-use-editor', on('editor'));
      const image = await upload(storage, editor, { name: 'alt-use', minRole: 'public' });
      await useImages([image.id]);

      const updated = await updateImage(db, storage, editor, image.id, { altText: 'Autre' });

      expect(updated.altText).toBe('Autre');
    });
  });
});
