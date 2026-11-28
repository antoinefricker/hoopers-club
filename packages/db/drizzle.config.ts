import { defineConfig } from 'drizzle-kit';

import { parseDatabaseUrl } from './src/env';

// db scripts run from packages/db, so the repository-level .env is two levels up.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file: rely on the process environment.
}

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  // Only commands that reach the database (migrate, studio) need credentials.
  ...(databaseUrl ? { dbCredentials: { url: parseDatabaseUrl(databaseUrl) } } : {}),
});
