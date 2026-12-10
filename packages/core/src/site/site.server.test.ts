import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Assignment, Role } from '../access/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { lockSiteSettings } from '../test-site-settings-lock';
import { SiteError, type SiteErrorCode } from './errors';
import { updateSiteSettings } from './mutations.server';
import { getSiteSettings } from './queries.server';
import { DEFAULT_HEADER_COLOR } from './rules';

const { user, roleAssignments, images, siteSettings } = schema;

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../db/migrations');

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('site settings (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  // The row is shared with the application and the other test files, so it is put back as found.
  let saved: typeof siteSettings.$inferSelect;
  let unlock: () => Promise<void>;
  // Waiting for the other files that use the row can take a while.
  beforeAll(async () => {
    ({ db, close } = createDb());
    unlock = await lockSiteSettings(db);
    const [row] = await db.select().from(siteSettings);
    saved = row!;
  }, 120_000);

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;

  afterAll(async () => {
    try {
      await cleanUpAfterTests(async () => {
        // The row first: it holds the images that are deleted next.
        await db
          .update(siteSettings)
          .set({
            title: saved.title,
            headerColor: saved.headerColor,
            headerTextColor: saved.headerTextColor,
            headerImageId: saved.headerImageId,
            headerLogoId: saved.headerLogoId,
            updatedAt: saved.updatedAt,
            updatedBy: saved.updatedBy,
          })
          .where(eq(siteSettings.id, 1));
        await db.delete(images).where(like(images.filename, `%-${suffix}.png`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
      });
    } finally {
      await unlock();
      await close();
    }
  });

  // Several tests create an admin with the same name, so each account gets its own number.
  let accounts = 0;
  async function createUser(name: string, ...assignments: Assignment[]) {
    const id = label(`${name}-${++accounts}`);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    for (const assignment of assignments) {
      await db.insert(roleAssignments).values({ userId: id, ...assignment });
    }
    return id;
  }

  async function createImage(name: string, minRole: Role | 'public' = 'public') {
    const [created] = await db
      .insert(images)
      .values({
        filename: `${label(name)}.png`,
        altText: `Texte de ${name}`,
        mimeType: 'image/png',
        sizeBytes: 1000,
        width: 800,
        height: 600,
        minRole,
      })
      .returning({ id: images.id });
    return created!.id;
  }

  const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

  const input = (overrides: Record<string, unknown> = {}) => ({
    title: `Titre ${suffix}`,
    headerColor: '#112233',
    headerTextColor: null,
    headerImageId: null,
    headerLogoId: null,
    ...overrides,
  });

  /** The code of the error of an operation that must fail with a SiteError. */
  async function codeOf(operation: Promise<unknown>): Promise<SiteErrorCode> {
    try {
      await operation;
    } catch (error) {
      expect(error).toBeInstanceOf(SiteError);
      return (error as SiteError).code;
    }
    throw new Error('The operation succeeded, but it should have been refused');
  }

  /** The stored row, whatever the module says, to prove that a refusal changed nothing. */
  async function row() {
    const [found] = await db.select().from(siteSettings);
    return found!;
  }

  describe('the default row', () => {
    it('is the one written by the migration, with the colour of the rules', () => {
      const files = readdirSync(MIGRATIONS_DIR).filter((file) =>
        /^\d{4}_site_settings\.sql$/.test(file),
      );
      expect(files).toHaveLength(1);
      const sql = readFileSync(join(MIGRATIONS_DIR, files[0]!), 'utf8');

      // `packages/db` cannot import the core, so this is where the two are held together.
      expect(sql).toContain(`'${DEFAULT_HEADER_COLOR}'`);
      expect(sql).toContain("'HoopersClub'");
    });
  });

  describe('updateSiteSettings and getSiteSettings', () => {
    it('lets an admin save the four values and read them back', async () => {
      const admin = await createUser('save-admin', global('admin'));
      const banner = await createImage('save-banner');
      const logo = await createImage('save-logo');

      const saved = await updateSiteSettings(
        db,
        admin,
        input({ headerImageId: banner, headerLogoId: logo }),
      );

      expect(saved).toMatchObject({
        title: `Titre ${suffix}`,
        headerColor: '#112233',
        headerImage: { id: banner, altText: 'Texte de save-banner' },
        headerLogo: { id: logo, altText: 'Texte de save-logo' },
      });
      expect(await getSiteSettings(db)).toEqual(saved);
    });

    it('computes the text colour from the colour, white on dark and black on light', async () => {
      const admin = await createUser('text-admin', global('admin'));

      expect(
        (await updateSiteSettings(db, admin, input({ headerColor: '#112233' }))).headerTextColor,
      ).toBe('#ffffff');
      expect(
        (await updateSiteSettings(db, admin, input({ headerColor: '#ffee88' }))).headerTextColor,
      ).toBe('#000000');
    });

    it('uses the text colour that an admin chose, even on a colour that asks for the other', async () => {
      const admin = await createUser('chosen-admin', global('admin'));

      const saved = await updateSiteSettings(
        db,
        admin,
        input({ headerColor: '#112233', headerTextColor: '#FFEE00' }),
      );

      expect(saved.headerTextColor).toBe('#ffee00');
      expect(saved.headerTextColorChoice).toBe('#ffee00');
      expect((await row()).headerTextColor).toBe('#ffee00');
      expect(await getSiteSettings(db)).toEqual(saved);
    });

    it('goes back to the computed text colour with null', async () => {
      const admin = await createUser('auto-admin', global('admin'));
      await updateSiteSettings(db, admin, input({ headerTextColor: '#ff0000' }));

      const saved = await updateSiteSettings(
        db,
        admin,
        input({ headerColor: '#ffee88', headerTextColor: null }),
      );

      expect(saved.headerTextColor).toBe('#000000');
      expect(saved.headerTextColorChoice).toBeNull();
      expect((await row()).headerTextColor).toBeNull();
    });

    it('stores the title and the colour in their clean form', async () => {
      const admin = await createUser('clean-admin', global('admin'));

      await updateSiteSettings(
        db,
        admin,
        input({ title: `  Les   Hoopers ${suffix} `, headerColor: '#ABC' }),
      );

      expect(await row()).toMatchObject({
        title: `Les Hoopers ${suffix}`,
        headerColor: '#aabbcc',
      });
    });

    it('removes an image with null, and lets one image be both the banner and the logo', async () => {
      const admin = await createUser('null-admin', global('admin'));
      const both = await createImage('null-both');

      const same = await updateSiteSettings(
        db,
        admin,
        input({ headerImageId: both, headerLogoId: both }),
      );
      expect(same.headerImage?.id).toBe(both);
      expect(same.headerLogo?.id).toBe(both);

      const cleared = await updateSiteSettings(
        db,
        admin,
        input({ headerImageId: null, headerLogoId: both }),
      );
      expect(cleared.headerImage).toBeNull();
      expect(cleared.headerLogo?.id).toBe(both);
    });

    it('keeps one row, and records who saved it and when', async () => {
      const first = await createUser('twice-first', global('admin'));
      const second = await createUser('twice-second', global('admin'));

      const one = await updateSiteSettings(db, first, input({ title: `Un ${suffix}` }));
      expect((await row()).updatedBy).toBe(first);
      const two = await updateSiteSettings(db, second, input({ title: `Deux ${suffix}` }));

      expect(await db.select().from(siteSettings)).toHaveLength(1);
      expect((await row()).updatedBy).toBe(second);
      expect(two.updatedAt.getTime()).toBeGreaterThanOrEqual(one.updatedAt.getTime());
      expect(two.title).toBe(`Deux ${suffix}`);
    });

    it('ends with one of two saves that run together, never a mix of them', async () => {
      const admin = await createUser('race-admin', global('admin'));
      const a = input({ title: `A ${suffix}`, headerColor: '#111111' });
      const b = input({ title: `B ${suffix}`, headerColor: '#eeeeee' });

      await Promise.all([updateSiteSettings(db, admin, a), updateSiteSettings(db, admin, b)]);

      const stored = await row();
      const pair = `${stored.title}|${stored.headerColor}`;
      expect([`A ${suffix}|#111111`, `B ${suffix}|#eeeeee`]).toContain(pair);
    });
  });

  describe('who may change the settings', () => {
    it.each([
      ['a manager', [global('manager')]],
      ['an editor', [global('editor')]],
      ['a member', [global('member')]],
      ['an account with no role', []],
    ] as const)('refuses %s, and nothing changes', async (name, assignments) => {
      const person = await createUser(`denied-${name.replaceAll(' ', '-')}`);
      for (const assignment of assignments) {
        await db.insert(roleAssignments).values({ userId: person, ...assignment });
      }
      const before = await row();

      expect(await codeOf(updateSiteSettings(db, person, input()))).toBe('forbidden');

      expect(await row()).toEqual(before);
    });

    it('refuses a person that does not exist, and asks nothing about the input first', async () => {
      const before = await row();

      expect(await codeOf(updateSiteSettings(db, `nobody-${suffix}`, input()))).toBe('forbidden');
      // A person who may not change the settings learns nothing about what is wrong with them.
      expect(await codeOf(updateSiteSettings(db, `nobody-${suffix}`, { title: '' }))).toBe(
        'forbidden',
      );

      expect(await row()).toEqual(before);
    });
  });

  describe('what is refused', () => {
    it.each([
      ['an empty title', { title: '' }],
      ['a title of spaces', { title: '   ' }],
      ['a title of 81 characters', { title: 'é'.repeat(81) }],
      ['a colour that is a name', { headerColor: 'red' }],
      ['a colour with the wrong length', { headerColor: '#12345' }],
      ['a text colour that is a name', { headerTextColor: 'white' }],
      ['an empty text colour', { headerTextColor: '' }],
      ['an image that is not an id', { headerImageId: 'banner.png' }],
      ['a logo that is not an id', { headerLogoId: 'logo.png' }],
    ])('refuses %s as invalid input, and nothing changes', async (_name, overrides) => {
      const admin = await createUser('invalid-admin', global('admin'));
      const before = await row();

      expect(await codeOf(updateSiteSettings(db, admin, input(overrides)))).toBe('invalid_input');

      expect(await row()).toEqual(before);
    });

    it('refuses a value that is not an object, and an unknown key', async () => {
      const admin = await createUser('shape-admin', global('admin'));
      const before = await row();

      expect(await codeOf(updateSiteSettings(db, admin, 'Les Hoopers'))).toBe('invalid_input');
      expect(await codeOf(updateSiteSettings(db, admin, input({ updatedBy: 'x' })))).toBe(
        'invalid_input',
      );

      expect(await row()).toEqual(before);
    });

    it.each([
      ['banner', 'headerImageId'],
      ['logo', 'headerLogoId'],
    ])(
      'refuses a %s that is restricted or that does not exist, and nothing changes',
      async (name, field) => {
        const admin = await createUser(`images-admin-${name}`, global('admin'));
        const restricted = await createImage(`restricted-${name}`, 'viewer');
        const before = await row();

        expect(await codeOf(updateSiteSettings(db, admin, input({ [field]: restricted })))).toBe(
          'header_image_not_public',
        );
        expect(await codeOf(updateSiteSettings(db, admin, input({ [field]: randomUUID() })))).toBe(
          'header_image_not_public',
        );

        expect(await row()).toEqual(before);
      },
    );

    it('refuses the whole change when one of the two images is restricted', async () => {
      const admin = await createUser('mixed-admin', global('admin'));
      const open = await createImage('mixed-open');
      const closed = await createImage('mixed-closed', 'member');
      const before = await row();

      expect(
        await codeOf(
          updateSiteSettings(
            db,
            admin,
            input({ title: `Changé ${suffix}`, headerImageId: open, headerLogoId: closed }),
          ),
        ),
      ).toBe('header_image_not_public');

      expect(await row()).toEqual(before);
    });
  });
});
