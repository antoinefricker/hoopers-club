import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createDb } from '../client';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');

/** Runs a query that the database must refuse, and returns the name of the constraint hit. */
async function constraintOf(attempt: Promise<unknown>): Promise<string | undefined> {
  try {
    await attempt;
  } catch (error) {
    return (error as { constraint?: string }).constraint;
  }
  throw new Error('The query was accepted, but the database should have refused it');
}

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('site settings schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID();
  const name = (label: string) => `${label}-${suffix}`;

  // The table has one row, shared by the application, the other test files and the tests of the
  // module in `packages/core`, which run at the same time. So these tests never write to it:
  // they run the migration on a scratch schema and work on that copy. Its foreign keys still
  // point to the real `images` and `user` tables, found through the search path.
  const schema = `site_settings_${suffix.replaceAll('-', '')}`;
  let client: PoolClient;
  let migration: string[];

  beforeAll(async () => {
    // The table is made by one migration and changed by the next ones, in order.
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((file) => /^\d{4}_site_(settings|text_color)\.sql$/.test(file))
      .sort();
    expect(files).toEqual(['0009_site_settings.sql', '0010_site_text_color.sql']);
    migration = files.flatMap((file) =>
      readFileSync(join(MIGRATIONS_DIR, file), 'utf8')
        .split('--> statement-breakpoint')
        .map((statement) => statement.trim())
        .filter(Boolean),
    );

    client = await pool.connect();
    await client.query(`create schema "${schema}"`);
    await client.query(`set search_path to "${schema}", public`);
    for (const statement of migration) await client.query(statement);
  });

  const defaults = async () =>
    client.query(
      `update site_settings
          set title = 'HoopersClub', header_color = '#18181b', header_text_color = null,
              header_image_id = null,
              header_logo_id = null, updated_by = null`,
    );
  afterEach(defaults);

  afterAll(async () => {
    await client.query('reset search_path');
    await client.query(`drop schema if exists "${schema}" cascade`);
    client.release();
    await pool.query('delete from images where filename like $1', [`%-${suffix}`]);
    await pool.query('delete from "user" where id like $1', [`%-${suffix}`]);
    await close();
  });

  async function addImage() {
    const result = await pool.query(
      `insert into images (filename, alt_text, mime_type, size_bytes, width, height, min_role)
       values ($1, 'Alt', 'image/png', 1000, 800, 600, 'public')
       returning id`,
      [name('header.png')],
    );
    return result.rows[0].id as string;
  }

  describe('the migration', () => {
    it('leaves one row with the default values, and the application table has one too', async () => {
      // The copy has just been made by the migration, and nothing has changed it yet.
      const { rows } = await client.query(
        `select id, title, header_color, header_text_color, header_image_id, header_logo_id,
              updated_by
           from "${schema}".site_settings`,
      );
      expect(rows).toEqual([
        {
          id: 1,
          title: 'HoopersClub',
          header_color: '#18181b',
          header_text_color: null,
          header_image_id: null,
          header_logo_id: null,
          updated_by: null,
        },
      ]);

      // The real table is only read: whoever saved it since the migration changed the values,
      // but there is still exactly one row.
      const real = await pool.query('select id from public.site_settings');
      expect(real.rows).toEqual([{ id: 1 }]);
    });
  });

  describe('the row', () => {
    it('is the only one, and the table accepts no other', async () => {
      expect(
        await constraintOf(
          client.query(
            "insert into site_settings (id, title, header_color) values (2, 'x', '#000000')",
          ),
        ),
      ).toBe('site_settings_singleton');
      expect(
        await constraintOf(
          client.query(
            "insert into site_settings (id, title, header_color) values (1, 'x', '#000000')",
          ),
        ),
      ).toBe('site_settings_pkey');
    });

    it('takes a title of 1 to 80 characters', async () => {
      await client.query("update site_settings set title = 'A'");
      await client.query('update site_settings set title = $1', ['é'.repeat(80)]);

      expect(await constraintOf(client.query("update site_settings set title = ''"))).toBe(
        'site_settings_title_length',
      );
      expect(
        await constraintOf(client.query('update site_settings set title = $1', ['é'.repeat(81)])),
      ).toBe('site_settings_title_length');
    });

    it('takes a colour written as #rrggbb in lower case, and nothing else', async () => {
      await client.query("update site_settings set header_color = '#0a1b2c'");

      for (const colour of ['red', '#fff', '#AABBCC', '#12345g', '#aabbccdd', 'aabbcc', '']) {
        expect(
          await constraintOf(client.query('update site_settings set header_color = $1', [colour])),
          colour,
        ).toBe('site_settings_header_color_hex');
      }
    });

    it('takes a text colour written as #rrggbb in lower case, or none', async () => {
      await client.query("update site_settings set header_text_color = '#ffeedd'");
      await client.query('update site_settings set header_text_color = null');

      for (const colour of ['white', '#fff', '#AABBCC', '#12345g', '#aabbccdd', 'aabbcc', '']) {
        expect(
          await constraintOf(
            client.query('update site_settings set header_text_color = $1', [colour]),
          ),
          colour,
        ).toBe('site_settings_header_text_color_hex');
      }
    });

    it('needs a title and a colour', async () => {
      await expect(client.query('update site_settings set title = null')).rejects.toMatchObject({
        code: '23502',
      });
      await expect(
        client.query('update site_settings set header_color = null'),
      ).rejects.toMatchObject({ code: '23502' });
    });
  });

  describe('the images', () => {
    it('can be set, left empty, and are the same kind of reference as the SEO image', async () => {
      const banner = await addImage();
      const logo = await addImage();

      await client.query('update site_settings set header_image_id = $1, header_logo_id = $2', [
        banner,
        logo,
      ]);
      await client.query('update site_settings set header_image_id = null, header_logo_id = null');
      // The same image can be both.
      await client.query('update site_settings set header_image_id = $1, header_logo_id = $1', [
        banner,
      ]);

      expect(
        await constraintOf(
          client.query('update site_settings set header_image_id = $1', [randomUUID()]),
        ),
      ).toBe('site_settings_header_image_id_images_id_fk');
      expect(
        await constraintOf(
          client.query('update site_settings set header_logo_id = $1', [randomUUID()]),
        ),
      ).toBe('site_settings_header_logo_id_images_id_fk');
    });

    it('keep an image of the library from being deleted while the row points to it', async () => {
      const banner = await addImage();
      const logo = await addImage();
      await client.query('update site_settings set header_image_id = $1, header_logo_id = $2', [
        banner,
        logo,
      ]);

      expect(await constraintOf(pool.query('delete from images where id = $1', [banner]))).toBe(
        'site_settings_header_image_id_images_id_fk',
      );
      expect(await constraintOf(pool.query('delete from images where id = $1', [logo]))).toBe(
        'site_settings_header_logo_id_images_id_fk',
      );

      // Once the row points elsewhere, the images can go.
      await client.query('update site_settings set header_image_id = null, header_logo_id = null');
      await pool.query('delete from images where id = any($1)', [[banner, logo]]);
    });
  });

  describe('the person who saved it', () => {
    it('is forgotten, and the row stays, when their account is deleted', async () => {
      const id = name('author');
      await pool.query('insert into "user" (id, name, email) values ($1, $1, $2)', [
        id,
        `${id}@hoopers-club.local`,
      ]);
      await client.query('update site_settings set updated_by = $1', [id]);

      await pool.query('delete from "user" where id = $1', [id]);

      const { rows } = await client.query('select updated_by from site_settings');
      expect(rows).toEqual([{ updated_by: null }]);
    });
  });
});
