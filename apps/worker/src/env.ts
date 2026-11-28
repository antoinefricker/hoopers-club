import { parseDatabaseUrl } from '@hoopers-club/db';

/** Reads the configuration of the worker. It fails fast, without echoing any value. */
export function readEnv(source: Record<string, string | undefined> = process.env) {
  return { databaseUrl: parseDatabaseUrl(source.DATABASE_URL) };
}
