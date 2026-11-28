import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { parseDatabaseUrl } from './env';
import * as schema from './schema';

/**
 * Creates a Drizzle client backed by a connection pool.
 * The pool connects lazily, so creating a client never touches the database.
 */
export function createDb(connectionString: unknown = process.env.DATABASE_URL) {
  const pool = new Pool({ connectionString: parseDatabaseUrl(connectionString) });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}

export type Database = ReturnType<typeof createDb>['db'];
