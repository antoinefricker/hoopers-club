import base from '@hoopers-club/config/eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  base,
  {
    // The seed is a tool for the repository: `packages/core` and `packages/db` never import it,
    // and it never imports from the apps (they are built on top of it, not the other way round).
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@hoopers-club/pwa',
                '@hoopers-club/pwa/*',
                '@hoopers-club/worker',
                '**/apps/**',
              ],
              message: 'packages/seed must not import from apps/*.',
            },
          ],
        },
      ],
    },
  },
]);
