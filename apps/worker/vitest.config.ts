import { defineConfig } from 'vitest/config';

// Some tests use the local database. Load the repository `.env` like the db scripts do;
// without it (or without DATABASE_URL) those tests are skipped.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file: rely on the process environment.
}

export default defineConfig({});
