import { defineConfig } from 'vitest/config';

// Lets editors and `pnpm exec vitest` run every package at once.
// The scripts used by CI (`pnpm test`) run each package's own Vitest through Turborepo.
export default defineConfig({
  test: {
    projects: ['packages/db', 'packages/core', 'apps/pwa', 'apps/worker'],
  },
});
