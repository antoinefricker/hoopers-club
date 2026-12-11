import { defineConfig } from 'vitest/config';

// The tests use the local database and the object storage, like the ones of `packages/core`.
// Load the repository `.env`; without it (or without DATABASE_URL) they are skipped.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file: rely on the process environment.
}

export default defineConfig({});
