/* eslint-disable @typescript-eslint/no-explicit-any -- hand-edited JSON in a test */
import {
  createMemoryStorage,
  type MemoryStorage,
} from '@hoopers-club/core/media/memory-storage.server';
import { schema } from '@hoopers-club/db';
import { seedDemoAccounts } from '@hoopers-club/db/seed-admin';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildExport, type OriginalReader } from './export';
import type { SeedFiles } from './files';
import { runImport } from './import';
import { DATA_DIRECTORY } from './paths';
import { parseSeed, readFiles, SeedDataError } from './read';
import { createTestDatabase, hasDatabase, type TestDatabase } from './test-database';

const readFromMemory =
  (storage: MemoryStorage): OriginalReader =>
  async (bucket, key) => {
    const object = storage.objects.get(`${bucket}/${key}`);
    if (!object) throw new Error(`No object ${bucket}/${key}`);
    return object.body;
  };

const dataFiles = await readFiles(DATA_DIRECTORY);

describe('files of the data folder', () => {
  it('are valid and consistent', () => {
    expect(() => parseSeed(dataFiles)).not.toThrow();
  });
});

describe.skipIf(!hasDatabase)('import and export on a database', () => {
  let database: TestDatabase;
  let storage: MemoryStorage;
  let exported: SeedFiles;

  beforeAll(async () => {
    database = await createTestDatabase();
    storage = createMemoryStorage();
    const seed = parseSeed(await readFiles(DATA_DIRECTORY));
    const result = await runImport(database.db, storage, seed, database.adminEmail);
    expect(result.status).toBe('imported');
    // The accounts of the base seed exist too, and must not show in the export.
    await seedDemoAccounts(database.db);
    exported = await buildExport(database.db, {
      readOriginal: readFromMemory(storage),
      baseEmails: [
        database.adminEmail,
        'manager@hoopers-club.local',
        'editor@hoopers-club.local',
        'member@hoopers-club.local',
        'viewer@hoopers-club.local',
      ],
    });
  }, 240_000);

  afterAll(async () => {
    await database?.drop();
  });

  it('exports to the files that were imported (round trip)', async () => {
    const original = await readFiles(DATA_DIRECTORY);
    expect([...exported.keys()].sort()).toEqual([...original.keys()].sort());
    for (const [name, content] of original) {
      if (typeof content === 'string') expect(exported.get(name), name).toBe(content);
      else expect(exported.get(name)?.length, name).toBeGreaterThan(0);
    }
  });

  it('imports an invitation as expired when the file says so, and the others as valid', async () => {
    const rows = await database.db.select().from(schema.invitations);
    const expiry = (email: string) =>
      rows.find((invitation) => invitation.email === email)!.expiresAt.getTime();

    expect(expiry('ancien-coach@hoopers-club.local')).toBeLessThan(Date.now());
    expect(expiry('nouveau-coach@hoopers-club.local')).toBeGreaterThan(Date.now());
  });

  it('exports the same bytes twice', async () => {
    const again = await buildExport(database.db, {
      readOriginal: readFromMemory(storage),
      baseEmails: [
        database.adminEmail,
        'manager@hoopers-club.local',
        'editor@hoopers-club.local',
        'member@hoopers-club.local',
        'viewer@hoopers-club.local',
      ],
    });
    expect([...again.keys()]).toEqual([...exported.keys()]);
    for (const [name, content] of exported) expect(again.get(name), name).toEqual(content);
  });

  it('writes a gallery with file names and no id', () => {
    const pages = exported.get('pages.json') as string;
    expect(pages).toContain('"images"');
    expect(pages).not.toContain('imageIds');
    expect(pages).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
  });

  it('leaves out the accounts of the base seed', () => {
    const accounts = exported.get('accounts.json') as string;
    for (const email of ['admin@', 'manager@', 'editor@', 'member@', 'viewer@']) {
      expect(accounts).not.toContain(email);
    }
  });

  it('imports an image shared by two scopes, used by a page of one of them', async () => {
    const image = (await database.db.select().from(schema.images)).find(
      (row) => row.filename === 'terrain-des-equipes-seniors.jpg',
    );
    expect(image).toBeDefined();
    const links = await database.db.select().from(schema.imageScopes);
    expect(links.filter((link) => link.imageId === image!.id)).toHaveLength(2);
  });

  it('imports the posts with their status, scope, taxonomy and layout', async () => {
    const rows = await database.db.select().from(schema.posts);
    const bySlug = new Map(rows.map((row) => [row.slug, row]));

    expect(rows).toHaveLength(8);
    expect(
      Object.fromEntries([...bySlug].map(([slug, row]) => [slug, row.publicationStatus])),
    ).toMatchObject({
      'victoire-u13': 'published',
      'calendrier-saison-2027-2028': 'draft',
      'stage-de-noel-annule': 'withdrawn',
    });
    expect(bySlug.get('informations-membres')!.minRole).toBe('member');
    const postLinks = await database.db.select().from(schema.postScopes);
    const scopesOfPost = (slug: string) =>
      postLinks.filter((link) => link.postId === bySlug.get(slug)!.id);
    expect(scopesOfPost('recap-sm1').length).toBeGreaterThanOrEqual(1);
    // One article of the demo content belongs to two scopes.
    expect(rows.some((row) => scopesOfPost(row.slug).length === 2)).toBe(true);
    expect(bySlug.get('victoire-u13')!.excerpt).toMatch(/52 à 47/);

    const links = await database.db.select().from(schema.postCategories);
    expect(links).toHaveLength(8);
    const blocks = await database.db.select().from(schema.layoutBlocks);
    expect(blocks.some((block) => block.layoutId === bySlug.get('victoire-u13')!.layoutId)).toBe(
      true,
    );
  });

  it('imports the sample play and shows it in a block of the coaches page', async () => {
    const play = (await database.db.select().from(schema.plays)).find(
      (row) => row.title === 'Horns : entrée et écran',
    );
    expect(play).toMatchObject({
      title: 'Horns : entrée et écran',
      publicationStatus: 'published',
      minRole: 'editor',
    });
    const playLinks = await database.db.select().from(schema.playScopes);
    expect(playLinks.some((link) => link.playId === play!.id)).toBe(true);
    // The document takes the id and the name of the row, not the ones of the sample.
    expect(play!.data).toMatchObject({ id: play!.id, name: play!.title });

    const blocks = await database.db
      .select()
      .from(schema.layoutBlocks)
      .where(eq(schema.layoutBlocks.type, 'play'));
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.data).toEqual({ playId: play!.id });
  });

  it('imports plays for teams through their scope and plays for nobody in particular', async () => {
    const rows = await database.db.select().from(schema.plays);
    expect(rows).toHaveLength(7);

    const links = await database.db.select().from(schema.playScopes);
    const scopeOfPlay = new Map(links.map((link) => [link.playId, link.scopeId]));
    const scoped = rows.filter((row) => scopeOfPlay.has(row.id));
    const unscoped = rows.filter((row) => !scopeOfPlay.has(row.id));
    expect(scoped.length).toBeGreaterThanOrEqual(3);
    expect(unscoped.length).toBeGreaterThanOrEqual(2);
    // The scoped ones are spread over several teams, and the unscoped ones are not all alike.
    expect(new Set(scoped.map((row) => scopeOfPlay.get(row.id))).size).toBeGreaterThanOrEqual(3);
    // One play is shared by two teams.
    expect(links.filter((link) => link.playId === scoped[0]!.id).length).toBeGreaterThanOrEqual(1);
    expect(new Set(links.map((link) => link.playId)).size).toBeLessThan(links.length);
    expect(new Set(unscoped.map((row) => row.publicationStatus)).size).toBeGreaterThan(1);
  });

  it('writes a play block with the title of the play and no id', () => {
    const pages = exported.get('pages.json') as string;
    expect(pages).toContain('"play": "Horns : entrée et écran"');
    expect(pages).not.toContain('playId');
    const plays = JSON.parse(exported.get('plays.json') as string);
    expect(plays[0].document).not.toHaveProperty('id');
    expect(plays[0].document).not.toHaveProperty('name');
  });

  it('points a menu item at a post and the blog route', async () => {
    const items = await database.db.select().from(schema.menuItems);
    const post = items.find((item) => item.targetType === 'post');
    expect(post?.postId).not.toBeNull();
    expect(items.some((item) => item.targetType === 'route' && item.route === 'blog')).toBe(true);
  });

  it('stops on a second import and says why, without changing anything', async () => {
    const before = (await database.db.select().from(schema.images)).length;
    const postsBefore = (await database.db.select().from(schema.posts)).length;
    const seed = parseSeed(await readFiles(DATA_DIRECTORY));
    const result = await runImport(database.db, storage, seed, database.adminEmail);
    expect(result).toMatchObject({ status: 'skipped' });
    expect((result as { reason: string }).reason).toContain('make db-reset');
    const after = await database.db.select().from(schema.images);
    expect(after).toHaveLength(before);
    expect(storage.objects.size).toBe(after.length * 4);
    expect(await database.db.select().from(schema.posts)).toHaveLength(postsBefore);
  });
});

describe('a file with a wrong reference', () => {
  it('refuses a play block with an unknown play, and two plays with the same title', async () => {
    const files = await readFiles(DATA_DIRECTORY);
    const pages = JSON.parse(files.get('pages.json') as string);
    const find = (list: Record<string, any>[]): Record<string, any> | undefined => {
      for (const page of list) {
        const found =
          page.blocks.find((b: Record<string, any>) => b.type === 'play') ?? find(page.children);
        if (found) return found;
      }
    };
    find(pages)!.play = 'no-such-play';
    files.set('pages.json', JSON.stringify(pages));
    expect(() => parseSeed(files)).toThrow(/the play "no-such-play" is not in plays\.json/);

    files.set('pages.json', dataFiles.get('pages.json')!);
    const plays = JSON.parse(files.get('plays.json') as string);
    files.set('plays.json', JSON.stringify([...plays, plays[0]]));
    expect(() => parseSeed(files)).toThrow(/this title is used twice/);

    files.set('plays.json', JSON.stringify([{ ...plays[0], scopes: ['no-such-scope'] }]));
    expect(() => parseSeed(files)).toThrow(/no-such-scope/);
  });

  it('is refused before anything is written', async () => {
    const files = await readFiles(DATA_DIRECTORY);
    const pages = JSON.parse(files.get('pages.json') as string);
    pages[0].scope = { mode: 'own', names: ['no-such-scope'] };
    files.set('pages.json', JSON.stringify(pages));
    expect(() => parseSeed(files)).toThrow(SeedDataError);
    expect(() => parseSeed(files)).toThrow(/no-such-scope/);

    const menus = JSON.parse(files.get('menus.json') as string);
    menus.main[0].target = { type: 'page', page: 'no/such/page' };
    files.set('pages.json', dataFiles.get('pages.json')!);
    files.set('menus.json', JSON.stringify(menus));
    expect(() => parseSeed(files)).toThrow(/no\/such\/page/);
  });

  it('refuses a post that names an unknown scope, image, category, tag or menu post', async () => {
    const files = await readFiles(DATA_DIRECTORY);
    const posts = () => JSON.parse(dataFiles.get('posts.json') as string);
    // A post that uses every reference, found by its slug: the file is sorted by slug.
    const first = (list: Record<string, any>[]) =>
      list.find((post) => post.slug === 'victoire-u13')!;
    const check = (mutate: (list: Record<string, any>[]) => void, message: RegExp) => {
      const list = posts();
      mutate(list);
      files.set('posts.json', JSON.stringify(list));
      expect(() => parseSeed(files)).toThrow(message);
    };

    check(
      (list) => (first(list).scopes = ['no-such-scope']),
      /posts\.json \(victoire-u13\).*no-such-scope/,
    );
    check((list) => (first(list).seo.image = 'no-such.png'), /no-such\.png/);
    check((list) => (first(list).categories = ['no-such-category']), /no-such-category/);
    check((list) => (first(list).tags = ['no-such-tag']), /no-such-tag/);
    check((list) => list.push({ ...first(list) }), /this slug is used twice/);

    files.set('posts.json', dataFiles.get('posts.json')!);
    const menus = JSON.parse(files.get('menus.json') as string);
    menus.main[0].target = { type: 'post', post: 'no-such-post' };
    files.set('menus.json', JSON.stringify(menus));
    expect(() => parseSeed(files)).toThrow(/no-such-post/);
  });
});
