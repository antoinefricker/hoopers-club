// A throwaway database for the tests: created next to the local one, migrated, with the first
// admin, and dropped at the end. The import needs an empty site and the shared database is never
// empty, so these tests do not use it.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createDb, type Database } from '@hoopers-club/db';
import { parseSeedEnv, seedAdmin } from '@hoopers-club/db/seed-admin';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

export const hasDatabase = Boolean(process.env.DATABASE_URL);

export type TestDatabase = { db: Database; adminEmail: string; drop: () => Promise<void> };

export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `hoopers_seed_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const server = createDb(process.env.DATABASE_URL);
  await server.pool.query(`CREATE DATABASE ${name}`);

  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${name}`;
  const own = createDb(url.toString());
  await migrate(own.db, {
    migrationsFolder: fileURLToPath(new URL('../../db/migrations', import.meta.url)),
  });
  const input = parseSeedEnv({});
  await seedAdmin(own.db, input);

  return {
    db: own.db,
    adminEmail: input.email,
    async drop() {
      await own.close();
      await server.pool.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await server.close();
    },
  };
}
